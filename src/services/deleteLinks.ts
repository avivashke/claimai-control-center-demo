import { Client, CustomTable } from '../types';
import { normalizeEmail, normalizeName, normalizePhone } from './crossTableSync';

/**
 * איתור רשומות מקושרות לפני מחיקה.
 * "מסונכרן" = אותה ישות (טלפון / אימייל / שם או חברה) מופיעה ביותר ממקום אחד:
 * כרטיס לקוח ב-CRM ושורה בטבלה מותאמת, או שורה בשתי טבלאות שונות.
 */

export interface LinkedRowRef {
  tableId: string;
  tableName: string;
  rowId: string;
  label: string;
}

interface Identity {
  phones: string[];
  emails: string[];
  names: string[];
}

const PHONE_LIKE = /^[\d\s+\-()]+$/;
const HEADER_LABELS = ['תאריך', 'שעה', 'id', 'מזהה'];

const uniquePush = (list: string[], value: string) => {
  if (value && !list.includes(value)) list.push(value);
};

const identityFromValues = (values: string[]): Identity => {
  const identity: Identity = { phones: [], emails: [], names: [] };
  values.forEach(raw => {
    const value = String(raw ?? '').trim();
    if (value.length < 3) return;

    if (value.includes('@')) {
      uniquePush(identity.emails, normalizeEmail(value));
      return;
    }

    const digits = value.replace(/\D/g, '');
    if (digits.length >= 9 && digits.length <= 15 && PHONE_LIKE.test(value)) {
      uniquePush(identity.phones, normalizePhone(value));
      return;
    }

    const norm = normalizeName(value);
    if (norm.length >= 3 && !HEADER_LABELS.includes(norm)) {
      uniquePush(identity.names, norm);
    }
  });
  return identity;
};

export const getClientIdentity = (client: Client): Identity =>
  identityFromValues([
    client.name || '',
    client.company || '',
    client.phone || '',
    client.email || ''
  ]);

export const getRowIdentity = (row: Record<string, any>): Identity =>
  identityFromValues(Object.values(row || {}).map(value => String(value ?? '')));

export const identitiesOverlap = (a: Identity, b: Identity): boolean =>
  a.emails.some(value => b.emails.includes(value)) ||
  a.phones.some(value => b.phones.includes(value)) ||
  a.names.some(value => b.names.includes(value));

export const getRowLabel = (row: Record<string, any>): string => {
  const preferredKeys = ['name', 'fullName', 'full_name', 'clientName', 'companyName', 'company', 'first_name'];
  for (const key of preferredKeys) {
    const value = String(row?.[key] ?? '').trim();
    if (value) return value;
  }
  const fallback = Object.entries(row || {}).find(([key, value]) =>
    key !== 'id' &&
    typeof value === 'string' &&
    value.trim().length >= 2 &&
    !/^\d+$/.test(String(value).trim())
  );
  return fallback ? String(fallback[1]).trim() : 'שורה ללא שם';
};

/** כל השורות בכל הטבלאות שמתאימות לכרטיס לקוח נתון. */
export const findClientLinkedRows = (client: Client, tables: CustomTable[] = []): LinkedRowRef[] => {
  const clientIdentity = getClientIdentity(client);
  const links: LinkedRowRef[] = [];

  tables.forEach(table => {
    (table.rows || []).forEach(row => {
      if (!row || row.id === undefined || row.id === null || row.id === '') return;
      if (identitiesOverlap(clientIdentity, getRowIdentity(row))) {
        links.push({
          tableId: table.id,
          tableName: table.name,
          rowId: String(row.id),
          label: getRowLabel(row)
        });
      }
    });
  });

  return links;
};

export interface TableRowLinks {
  client: Client | null;
  rows: LinkedRowRef[];
}

/** כל הרשומות המקושרות לשורה בטבלה מותאמת: לקוח ב-CRM ושורות בטבלאות אחרות. */
export const findTableRowLinks = (
  currentTable: CustomTable,
  row: Record<string, any>,
  tables: CustomTable[] = [],
  clients: Client[] = []
): TableRowLinks => {
  const rowIdentity = getRowIdentity(row);

  const client = clients.find(candidate => identitiesOverlap(rowIdentity, getClientIdentity(candidate))) || null;

  const rows: LinkedRowRef[] = [];
  tables.forEach(table => {
    if (table.id === currentTable.id) return;
    (table.rows || []).forEach(otherRow => {
      if (!otherRow || otherRow.id === undefined || otherRow.id === null || otherRow.id === '') return;
      if (String(otherRow.id) === String(row.id)) return;
      if (identitiesOverlap(rowIdentity, getRowIdentity(otherRow))) {
        rows.push({
          tableId: table.id,
          tableName: table.name,
          rowId: String(otherRow.id),
          label: getRowLabel(otherRow)
        });
      }
    });
  });

  return { client, rows };
};

export const hasLinkedRecords = (links: TableRowLinks): boolean =>
  Boolean(links.client) || links.rows.length > 0;
