import { Client } from '../types';
import { db, saveClient, noteBodyKey } from './db';
import { getWorkerUrl, getWorkerToken } from './aiWorkerService';

/**
 * גיבוי אוטומטי של הערות הלקוחות ל-Cloudflare (KV דרך ה-Worker).
 *  - כל שמירת לקוח עם הערות נשלחת ברקע (debounced) אל POST /api/notes.
 *  - בטעינת המערכת נשלפות ההערות מהענן וממוזגות לתוך IndexedDB בלי למחוק הערות קיימות,
 *    כך שהיסטוריית ההערות שורדת גם ניקוי localStorage / מחשב חדש.
 */

const CLOUD_NOTES_KEY = 'claimai_cloud_notes_enabled';
const DEBOUNCE_MS = 4000;

export const isCloudNotesEnabled = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (!getWorkerUrl()) return false;
  return localStorage.getItem(CLOUD_NOTES_KEY) === 'on';
};

export const setCloudNotesEnabled = (enabled: boolean): void => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CLOUD_NOTES_KEY, enabled ? 'on' : 'off');
};

export interface CloudNotesStatus {
  ok: boolean;
  savedClients: number;
  savedAt: string | null;
  message: string;
}

const notesRequest = async (init?: RequestInit): Promise<Response> => {
  const token = getWorkerToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    headers['X-ClaimAI-Token'] = token;
  }
  return fetch(`${getWorkerUrl()}/api/notes`, { ...init, headers });
};

/** שליחת ההערות של לקוחות ספציפיים (או של כל הלקוחות אם לא צוינו) לענן. */
export const pushNotesToCloud = async (clients?: Client[]): Promise<CloudNotesStatus> => {
  try {
    const list = clients && clients.length > 0
      ? clients
      : await db.clients.toArray();
    const notes = list
      .filter(c => (c.lastNote || '').trim() || (c.generalNotes || '').trim())
      .map(c => ({
        id: c.id,
        name: c.name,
        lastNote: c.lastNote || '',
        generalNotes: c.generalNotes || '',
        updatedAt: new Date().toISOString()
      }));

    const res = await notesRequest({ method: 'POST', body: JSON.stringify({ notes }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        savedClients: 0,
        savedAt: null,
        message: `שמירת ההערות בענן נכשלה (HTTP ${res.status})${data?.error ? `: ${data.error}` : ''}`
      };
    }
    return {
      ok: true,
      savedClients: data.savedClients ?? notes.length,
      savedAt: data.savedAt ?? null,
      message: `ההערות נשמרו בענן (${data.savedClients ?? notes.length} לקוחות).`
    };
  } catch (err: any) {
    return { ok: false, savedClients: 0, savedAt: null, message: `שגיאת רשת בשמירת ההערות: ${err?.message || err}` };
  }
};

/** משיכת ההערות מהענן ומיזוגן אל הלקוחות המקומיים בלי למחוק הערות קיימות. */
export const pullNotesFromCloud = async (): Promise<{ ok: boolean; updated: number; message: string }> => {
  try {
    const res = await notesRequest({ method: 'GET' });
    const data = await res.json().catch(() => ({}));
    const remote: any[] = Array.isArray(data.notes) ? data.notes : [];
    if (!res.ok || remote.length === 0) {
      return { ok: res.ok, updated: 0, message: remote.length === 0 ? 'אין עדיין הערות בענן.' : `שליפת הערות נכשלה (HTTP ${res.status}).` };
    }

    const clients = await db.clients.toArray();
    const byId = new Map(clients.map(c => [c.id, c]));
    let updated = 0;

    for (const entry of remote) {
      const client = byId.get(entry.id);
      if (!client) continue;
      const remoteNote = String(entry.lastNote || '').trim();
      if (!remoteNote) continue;

      const existing = (client.lastNote || '')
        .split('\n---\n')
        .map(l => l.trim())
        .filter(Boolean);
      const existingKeys = new Set(existing.map(noteBodyKey));

      const merged: string[] = [];
      for (const line of remoteNote.split('\n---\n')) {
        const clean = line.replace(/\s+/g, ' ').trim();
        if (clean.length < 3) continue;
        const key = noteBodyKey(clean);
        if (!key || existingKeys.has(key)) continue;
        const contained = existing.some(e => {
          const eKey = noteBodyKey(e);
          return eKey.length > 8 && (eKey.includes(key) || key.includes(eKey));
        });
        if (contained) continue;
        existingKeys.add(key);
        merged.push(clean);
      }

      if (merged.length === 0) continue;

      const general = String(entry.generalNotes || '');
      const nextClient: Client = {
        ...client,
        lastNote: [...existing, ...merged].join('\n---\n'),
        generalNotes: general && !client.generalNotes ? general : client.generalNotes
      };
      await saveClient(nextClient);
      byId.set(nextClient.id, nextClient);
      updated++;
    }

    return { ok: true, updated, message: updated > 0 ? `שוחזרו הערות מהענן ל-${updated} לקוחות.` : 'ההערות המקומיות כבר מעודכנות מול הענן.' };
  } catch (err: any) {
    return { ok: false, updated: 0, message: `שגיאה בשחזור ההערות מהענן: ${err?.message || err}` };
  }
};

// ─── שמירה אוטומטית דה-באונסית ───────────────────────────────────────────────
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingIds = new Set<string>();

/** נקרא אוטומטית אחרי כל saveClient — מתזמן שמירת ענן אחת משותפת. */
export const scheduleCloudNotesSave = (clients: Client | Client[]): void => {
  if (!isCloudNotesEnabled()) return;
  const list = Array.isArray(clients) ? clients : [clients];
  for (const c of list) {
    if ((c.lastNote || '').trim() || (c.generalNotes || '').trim()) {
      pendingIds.add(c.id);
    }
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    const ids = Array.from(pendingIds);
    pendingIds = new Set();
    debounceTimer = null;
    if (ids.length === 0) return;
    db.clients.bulkGet(ids).then(found => {
      pushNotesToCloud(found.filter(Boolean) as Client[]).catch(err =>
        console.warn('Cloud notes auto-save failed:', err)
      );
    });
  }, DEBOUNCE_MS);
};
