import { Client } from '../types';
import { db, saveClient, noteBodyKey } from './db';
import { getSheetsWebhookUrl } from './googleSheetsBackupService';
import { getMappedClientField, normalizeName, normalizePhone, normalizeEmail } from './crossTableSync';

/**
 * סנכרון היסטוריית ההערות של הלקוחות מול גיליון ההערות המרכזי בגוגל שיטס.
 * הגיליון המבוקש: DEMO_NOTES_SPREADSHEET_ID (טאב gid=0)
 *
 * הקריאה מתבצעת דרך אותו Web App (Apps Script) שמשמש לסנכרון הדו-כיווני,
 * עם action=notes_history. כך הסקריפט קורא את הגיליון בהרשאות הבעלים שלו
 * והדפדפן לא צריך הרשאות גוגל נוספות.
 */
export const NOTES_HISTORY_SPREADSHEET_ID = 'DEMO_NOTES_SPREADSHEET_ID';
export const NOTES_HISTORY_GID = '0';
export const NOTES_HISTORY_SHEET_URL = `https://docs.google.com/spreadsheets/d/${NOTES_HISTORY_SPREADSHEET_ID}/edit?gid=${NOTES_HISTORY_GID}#gid=${NOTES_HISTORY_GID}`;

const LAST_NOTES_SYNC_KEY = 'claimai_notes_history_last_sync';

const DATE_RE = /(\d{1,2})[./](\d{1,2})[./](\d{4})/;
const TIME_RE = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;
const ID_RE = /^L\d{1,4}$/i;
const HEADER_WORDS = ['תאריך', 'שעה', 'הערה', 'הערות', 'לקוח', 'שם', 'מזהה', 'תוכן', 'id', 'name', 'date', 'time', 'note'];

export const getLastNotesHistorySync = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(LAST_NOTES_SYNC_KEY);
};

const collapseLine = (line: string): string =>
  String(line || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\|\s*/g, ' | ')
    .trim();

const parseNoteTimestamp = (line: string): number | null => {
  const dateMatch = String(line || '').match(DATE_RE);
  if (!dateMatch) return null;
  const day = parseInt(dateMatch[1], 10);
  const month = parseInt(dateMatch[2], 10);
  const year = parseInt(dateMatch[3], 10);
  const timeMatch = String(line).match(TIME_RE);
  const hours = timeMatch ? parseInt(timeMatch[1], 10) : 0;
  const minutes = timeMatch ? parseInt(timeMatch[2], 10) : 0;
  const ts = new Date(year, month - 1, day, hours, minutes).getTime();
  return isNaN(ts) ? null : ts;
};

const isHeaderRow = (cells: string[]): boolean =>
  cells.length > 0 && cells.every(cell => HEADER_WORDS.includes(cell.toLowerCase()));

const findClientForCells = (cells: string[], clients: Client[]): Client | null => {
  for (const cell of cells) {
    if (ID_RE.test(cell)) {
      const byId = clients.find(c => c.id.toUpperCase() === cell.toUpperCase());
      if (byId) return byId;
    }
  }

  for (const cell of cells) {
    if (cell.length < 3) continue;
    const norm = normalizeName(cell);
    const byName = clients.find(c => normalizeName(c.name) === norm);
    if (byName) return byName;
    const byCompany = clients.find(c => normalizeName(c.company) === norm);
    if (byCompany) return byCompany;
  }

  for (const cell of cells) {
    const phone = normalizePhone(cell);
    if (phone && phone.length >= 9) {
      const byPhone = clients.find(c => normalizePhone(c.phone) === phone);
      if (byPhone) return byPhone;
    }
    if (cell.includes('@')) {
      const email = normalizeEmail(cell);
      const byEmail = clients.find(c => normalizeEmail(c.email) === email);
      if (byEmail) return byEmail;
    }
  }

  return null;
};

/** בונה שורת הערה מתוך שורה בגיליון, גם אם העמודות מפוצלות (תאריך | שעה | הערה). */
const buildNoteLineFromRow = (cells: string[]): string | null => {
  const fullLine = cells.find(cell => DATE_RE.test(cell) && cell.includes('|'));
  if (fullLine) return collapseLine(fullLine);

  const dateCell = cells.find(cell => DATE_RE.test(cell));
  const timeCell = cells.find(cell => /^([01]?\d|2[0-3]):[0-5]\d$/.test(cell));
  const textCells = cells.filter(cell =>
    cell !== dateCell &&
    cell !== timeCell &&
    !ID_RE.test(cell) &&
    !cell.includes('@') &&
    !HEADER_WORDS.includes(cell.toLowerCase())
  );

  if (dateCell) {
    return collapseLine([dateCell, timeCell, ...textCells].filter(Boolean).join(' | '));
  }

  // הערה ללא תאריך: ניקח רק טקסט בעל אורך משמעותי
  const meaningful = textCells.filter(cell => cell.length >= 8);
  if (meaningful.length > 0) return collapseLine(meaningful.join(' | '));
  return null;
};

const toRowArray = (row: any): string[] => {
  if (Array.isArray(row)) return row.map(cell => String(cell ?? '').trim());
  if (row && typeof row === 'object') return Object.values(row).map((cell: any) => String(cell ?? '').trim());
  return [];
};

/** ממזג הערות חדשות לכרטיס הלקוח, בלי כפילויות, מהחדש לישן. */
export const mergeNotesIntoClient = (client: Client, incomingLines: string[]): Client | null => {
  const existing = (client.lastNote || '')
    .split('\n---\n')
    .map(line => line.trim())
    .filter(Boolean);

  const knownKeys = new Set(existing.map(noteBodyKey));
  const added: string[] = [];

  incomingLines.forEach(line => {
    const clean = collapseLine(line);
    if (clean.length < 3) return;
    const key = noteBodyKey(clean);
    if (!key || knownKeys.has(key)) return;
    // גם התאמת "מכיל" כדי לא לשכפל הערה עם חתימת מחבר שונה
    const alreadyIncluded = existing.some(e => {
      const eKey = noteBodyKey(e);
      return eKey.length > 8 && (eKey.includes(key) || key.includes(eKey));
    });
    if (alreadyIncluded) return;
    knownKeys.add(key);
    added.push(clean);
  });

  if (added.length === 0) return null;

  const merged = [...existing, ...added].sort((a, b) => {
    const ta = parseNoteTimestamp(a) ?? 0;
    const tb = parseNoteTimestamp(b) ?? 0;
    return tb - ta;
  });

  return {
    ...client,
    lastNote: merged.join('\n---\n'),
    updatedBy: 'Google Sheets · היסטוריית הערות',
    updatedDate: new Date().toISOString().slice(0, 10)
  };
};

const fetchNotesHistoryRows = async (): Promise<{ ok: boolean; rows: any[]; message: string }> => {
  const webhookUrl = getSheetsWebhookUrl();
  if (!webhookUrl) {
    return { ok: false, rows: [], message: 'לא הוגדר Webhook של Google Sheets.' };
  }

  const separator = webhookUrl.includes('?') ? '&' : '?';
  const url = `${webhookUrl}${separator}action=notes_history&spreadsheetId=${NOTES_HISTORY_SPREADSHEET_ID}&gid=${NOTES_HISTORY_GID}`;

  try {
    const res = await fetch(url, { method: 'GET' });
    if (!res.ok) {
      return { ok: false, rows: [], message: `שגיאת רשת בגיליון ההערות (HTTP ${res.status}).` };
    }
    const data = await res.json();
    if (data?.status === 'error') {
      return { ok: false, rows: [], message: `הסקריפט החזיר שגיאה: ${data.error || 'לא ידועה'}` };
    }
    const rows = data?.notesHistory || data?.notes || [];
    if (!Array.isArray(rows) || rows.length === 0) {
      return { ok: false, rows: [], message: 'גיליון ההערות ריק או שאינו נגיש לסקריפט.' };
    }
    return { ok: true, rows, message: `נקראו ${rows.length} שורות מגיליון ההערות.` };
  } catch (err: any) {
    return { ok: false, rows: [], message: `שגיאה בקריאת גיליון ההערות: ${err?.message || err}` };
  }
};

/**
 * דחיפת הערה חדשה מהאפליקציה אל לשונית «ראשי» בגיליון ההערות (דו-כיווני).
 * נכתבת כשורה חדשה: תאריך | שעה | מזהה | שם | הערה — כך כל מכשיר שימשוך
 * את הגיליון יקבל את ההערה גם אם ההערות המקומיות נמחו.
 */
export const appendNoteToSheets = async (
  client: Client,
  noteLine: string
): Promise<{ ok: boolean; message: string }> => {
  const webhookUrl = getSheetsWebhookUrl();
  if (!webhookUrl) return { ok: false, message: 'לא הוגדר Webhook של Google Sheets.' };
  const clean = collapseLine(noteLine);
  if (!clean || clean.length < 3) return { ok: false, message: 'הערה ריקה.' };

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'append_note',
        spreadsheetId: NOTES_HISTORY_SPREADSHEET_ID,
        gid: NOTES_HISTORY_GID,
        clientId: client.id,
        clientName: client.name,
        company: client.company || '',
        noteLine: clean,
        timestamp: new Date().toISOString()
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.status === 'error') {
      return { ok: false, message: `שליחת ההערה לגיליון נכשלה: ${data?.error || res.status}` };
    }
    return { ok: true, message: 'ההערה נוספה לגיליון ההערות.' };
  } catch (err: any) {
    return { ok: false, message: `שגיאת רשת בשליחת ההערה לגיליון: ${err?.message || err}` };
  }
};

export interface NotesHistorySyncResult {
  success: boolean;
  updatedClients: number;
  updatedTables: number;
  message: string;
}

/**
 * מושך את גיליון ההערות ומסנכרן אותו לכל הלקוחות בכל הטבלאות.
 */
export const syncClientNotesHistoryFromSheet = async (): Promise<NotesHistorySyncResult> => {
  const fetched = await fetchNotesHistoryRows();
  if (!fetched.ok) {
    return { success: false, updatedClients: 0, updatedTables: 0, message: fetched.message };
  }

  const clients = await db.clients.toArray();
  if (clients.length === 0) {
    return { success: false, updatedClients: 0, updatedTables: 0, message: 'מאגר הלקוחות ריק — אין למה למזג.' };
  }

  const notesByClientId = new Map<string, string[]>();

  fetched.rows.forEach((rawRow: any) => {
    const cells = toRowArray(rawRow).filter(Boolean);
    if (cells.length === 0 || isHeaderRow(cells)) return;

    const client = findClientForCells(cells, clients);
    if (!client) return;

    const noteLine = buildNoteLineFromRow(cells);
    if (!noteLine) return;

    const list = notesByClientId.get(client.id) || [];
    list.push(noteLine);
    notesByClientId.set(client.id, list);
  });

  if (notesByClientId.size === 0) {
    return {
      success: true,
      updatedClients: 0,
      updatedTables: 0,
      message: 'גיליון ההערות נקרא, אך לא זוהו לקוחות תואמים לפי שם / טלפון / אימייל / מזהה.'
    };
  }

  const updatedClientMap = new Map<string, Client>();
  for (const [clientId, lines] of notesByClientId) {
    const client = clients.find(c => c.id === clientId);
    if (!client) continue;
    const merged = mergeNotesIntoClient(client, lines);
    if (merged) {
      await saveClient(merged);
      updatedClientMap.set(merged.id, merged);
    }
  }

  // הפצה לכל הטבלאות המותאמות שיש בהן עמודת הערות
  let updatedTables = 0;
  if (updatedClientMap.size > 0) {
    const tables = await db.customTables.toArray();
    for (const table of tables) {
      const noteColumn = table.columns.find(col => getMappedClientField(col.key, col.label)?.clientField === 'lastNote');
      if (!noteColumn) continue;

      let changed = false;
      const rows = table.rows.map(row => {
        const rowValues = Object.values(row).map(v => String(v ?? '').trim());
        const match = findClientForCells(rowValues, Array.from(updatedClientMap.values()));
        if (!match) return row;
        if (String(row[noteColumn.key] || '') === match.lastNote) return row;
        changed = true;
        return { ...row, [noteColumn.key]: match.lastNote };
      });

      if (changed) {
        await db.customTables.put({ ...table, rows, updatedAt: new Date().toISOString() });
        updatedTables++;
      }
    }
  }

  const now = new Date().toISOString();
  if (typeof window !== 'undefined') {
    localStorage.setItem(LAST_NOTES_SYNC_KEY, now);
  }

  return {
    success: true,
    updatedClients: updatedClientMap.size,
    updatedTables,
    message: updatedClientMap.size > 0
      ? `סונכרנה היסטוריית הערות ל-${updatedClientMap.size} לקוחות ועודכנו ${updatedTables} טבלאות.`
      : 'ההערות בגיליון כבר מסונכרנות — לא נמצאו הערות חדשות.'
  };
};
