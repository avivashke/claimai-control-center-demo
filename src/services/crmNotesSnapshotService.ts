import snapshot from '../data/crmNotesSnapshot.json';
import { Client } from '../types';
import { db, saveClient, noteBodyKey } from './db';
import { normalizeEmail, normalizeName, normalizePhone } from './crossTableSync';

/**
 * סנכרון ההערות מייצוא גיליון «ראשי» (Claimai_CRM) אל המערכת:
 *  1. טבלת ה-CRM הראשית — הערה אחרונה + הערות כלליות לכל לקוח.
 *  2. טבלת «דוח לקוחות ללא תיקים» — עמודת ההערות של כל שורה שמזוהה עם לקוח.
 *
 * המיזוג הוא איחוד בלבד: הערות שקיימות אצל המשתמש נשמרות, ונוספות רק הערות
 * שחסרות. כך סנכרון חוזר לא מוחק הערות שנכתבו במערכת.
 */

export interface CrmNotesSnapshotEntry {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  lastNote: string;
  generalNotes: string;
}

interface CrmNotesSnapshotFile {
  version: string;
  source: string;
  generatedAt: string;
  entries: CrmNotesSnapshotEntry[];
}

const STORAGE_KEY = 'claimai_crm_notes_snapshot_version';
const NO_CASES_TABLE_ID = 'table-no-cases';

export const CRM_NOTES_SNAPSHOT = snapshot as unknown as CrmNotesSnapshotFile;

const POINTER_NOTE = /ראה טבלה ראשי/;
const DATE_IN_LINE = /(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s*\|\s*(\d{1,2}):(\d{2}))?/;

/** הגיליון משטח הערות מרובות לשורה אחת עם מפריד ---, ולכן מפצלים בחזרה. */
const splitNoteLines = (value?: string): string[] => {
  if (!value) return [];
  return String(value)
    .split(/\s*-{3,}\s*/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(line => line.length > 0);
};

const noteTimestamp = (line: string): number => {
  const match = String(line).match(DATE_IN_LINE);
  if (!match) return 0;
  const [, day, month, year, hours, minutes] = match;
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hours || 0),
    Number(minutes || 0)
  ).getTime();
};

const containsSameNote = (existingKey: string, incomingKey: string): boolean => {
  if (!existingKey || !incomingKey) return false;
  if (existingKey === incomingKey) return true;
  // השוואת "מכיל" רק להערות ארוכות מספיק, כדי לא לאבד הערות קצרות שונות
  if (incomingKey.length >= 12 && existingKey.includes(incomingKey)) return true;
  if (existingKey.length >= 12 && incomingKey.includes(existingKey)) return true;
  return false;
};

/** ממזג את הערות הייצוא לכרטיס לקוח בלי למחוק הערות קיימות. */
export const mergeSnapshotIntoClient = (
  client: Client,
  entry: CrmNotesSnapshotEntry
): Client | null => {
  const existing = (client.lastNote || '')
    .split('\n---\n')
    .map(line => line.trim())
    .filter(Boolean);

  const existingKeys = existing.map(noteBodyKey).filter(Boolean);
  const added: string[] = [];

  splitNoteLines(entry.lastNote).forEach(line => {
    const key = noteBodyKey(line);
    if (!key) return;
    if (existingKeys.some(existingKey => containsSameNote(existingKey, key))) return;
    if (added.some(addedLine => containsSameNote(noteBodyKey(addedLine), key))) return;
    added.push(line);
  });

  let generalNotes = client.generalNotes || '';
  const incomingGeneral = (entry.generalNotes || '').trim();
  if (incomingGeneral) {
    const localGeneral = generalNotes.trim();
    if (!localGeneral) {
      generalNotes = incomingGeneral;
    } else if (
      !localGeneral.includes(incomingGeneral) &&
      incomingGeneral.includes(localGeneral)
    ) {
      // הייצוא מכיל את מה שיש מקומית ועוד — הוא העדכני יותר
      generalNotes = incomingGeneral;
    }
  }

  if (added.length === 0 && generalNotes === (client.generalNotes || '')) {
    return null;
  }

  const mergedNotes = [...existing, ...added].sort(
    (a, b) => noteTimestamp(b) - noteTimestamp(a)
  );

  return {
    ...client,
    lastNote: mergedNotes.join('\n---\n'),
    generalNotes,
    updatedBy: 'סנכרון גיליון ראשי',
    updatedDate: new Date().toISOString().slice(0, 10)
  };
};

const buildEntryLookups = (entries: CrmNotesSnapshotEntry[]) => {
  const byEmail = new Map<string, CrmNotesSnapshotEntry>();
  const byPhone = new Map<string, CrmNotesSnapshotEntry>();
  const byName = new Map<string, CrmNotesSnapshotEntry>();

  entries.forEach(entry => {
    if (entry.email) byEmail.set(normalizeEmail(entry.email), entry);
    if (entry.phone) byPhone.set(normalizePhone(entry.phone), entry);
    if (entry.name) byName.set(normalizeName(entry.name), entry);
  });

  return { byEmail, byPhone, byName };
};

const findEntryForRow = (
  row: Record<string, any>,
  lookups: ReturnType<typeof buildEntryLookups>
): CrmNotesSnapshotEntry | null => {
  const email = normalizeEmail(row.email || '');
  if (email && lookups.byEmail.has(email)) return lookups.byEmail.get(email)!;

  const phone = normalizePhone(row.companyPhone || row.phone || '');
  if (phone && phone.length >= 9 && lookups.byPhone.has(phone)) return lookups.byPhone.get(phone)!;

  const name = normalizeName(row.fullName || row.name || '');
  if (name && lookups.byName.has(name)) return lookups.byName.get(name)!;

  return null;
};

/** מעדכן את עמודת ההערות בטבלת «דוח לקוחות ללא תיקים». */
const syncNoCasesTableNotes = async (
  entries: CrmNotesSnapshotEntry[]
): Promise<{ updatedRows: number; table: any | null }> => {
  const table = await db.customTables.get(NO_CASES_TABLE_ID);
  if (!table) return { updatedRows: 0, table: null };

  const noteColumn =
    table.columns.find(col => col.key === 'notes') ||
    table.columns.find(col => col.label.includes('הער'));
  if (!noteColumn) return { updatedRows: 0, table: null };

  const lookups = buildEntryLookups(entries);
  let updatedRows = 0;

  const rows = table.rows.map(row => {
    const entry = findEntryForRow(row, lookups);
    if (!entry) return row;

    const incoming = splitNoteLines(entry.lastNote).join(' | ').trim();
    if (!incoming) return row;

    const current = String(row[noteColumn.key] ?? '').trim();
    if (current && containsSameNote(noteBodyKey(current), noteBodyKey(incoming))) return row;

    const nextValue = !current || POINTER_NOTE.test(current)
      ? incoming
      : `${current} | ${incoming}`;

    updatedRows++;
    return { ...row, [noteColumn.key]: nextValue };
  });

  if (updatedRows === 0) return { updatedRows: 0, table: null };

  const updatedTable = {
    ...table,
    rows,
    updatedAt: new Date().toISOString().slice(0, 10)
  };
  await db.customTables.put(updatedTable);
  return { updatedRows, table: updatedTable };
};

export interface CrmNotesSyncResult {
  success: boolean;
  updatedClients: number;
  updatedRows: number;
  version: string;
  message: string;
}

/**
 * מריץ את סנכרון ההערות פעם אחת לכל גרסת ייצוא (או בכוח).
 */
export const applyCrmNotesSnapshot = async (force = false): Promise<CrmNotesSyncResult> => {
  const { version, entries } = CRM_NOTES_SNAPSHOT;

  if (typeof window === 'undefined') {
    return { success: false, updatedClients: 0, updatedRows: 0, version, message: 'אין דפדפן' };
  }

  if (!force && localStorage.getItem(STORAGE_KEY) === version) {
    return {
      success: true,
      updatedClients: 0,
      updatedRows: 0,
      version,
      message: 'ההערות מייצוא הגיליון כבר מסונכרנות.'
    };
  }

  try {
    const clients = await db.clients.toArray();
    const clientsById = new Map(clients.map(client => [client.id, client]));

    let updatedClients = 0;
    for (const entry of entries) {
      const client = clientsById.get(entry.id);
      if (!client) continue;
      const merged = mergeSnapshotIntoClient(client, entry);
      if (!merged) continue;
      await saveClient(merged);
      updatedClients++;
    }

    const { updatedRows } = await syncNoCasesTableNotes(entries);

    localStorage.setItem(STORAGE_KEY, version);

    return {
      success: true,
      updatedClients,
      updatedRows,
      version,
      message: `סונכרנו הערות ל-${updatedClients} לקוחות ועודכנו ${updatedRows} שורות ב«דוח לקוחות ללא תיקים».`
    };
  } catch (err: any) {
    return {
      success: false,
      updatedClients: 0,
      updatedRows: 0,
      version,
      message: `שגיאה בסנכרון הערות הגיליון: ${err?.message || err}`
    };
  }
};

export const isCrmNotesSnapshotApplied = (): boolean => {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(STORAGE_KEY) === CRM_NOTES_SNAPSHOT.version;
};
