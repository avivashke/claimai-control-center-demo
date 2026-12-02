import { Client } from '../types';

/**
 * אוסף רקורסיבית את כל הערכים הפרימיטיביים מתוך אובייקט — כולל מערכים,
 * אנשי קשר, שדות מותאמים וכל שדה אחר שקיים בכרטיס הלקוח.
 */
const collectPrimitiveValues = (value: unknown, out: string[]): void => {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    if (value.trim()) out.push(value);
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    out.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    value.forEach(item => collectPrimitiveValues(item, out));
    return;
  }
  if (typeof value === 'object') {
    Object.values(value as Record<string, unknown>).forEach(item => collectPrimitiveValues(item, out));
  }
};

/** טקסט חיפוש מלא עבור כרטיס לקוח: כל המידע בכרטיס, כולל הערות של כל המשתמשים. */
export const buildClientSearchText = (client: Client): string => {
  const values: string[] = [];
  collectPrimitiveValues(client, values);
  return values.join(' ').toLowerCase();
};

/**
 * בדיקת התאמה לחיפוש חופשי. כל מילה בשאילתה חייבת להופיע איפשהו בכרטיס
 * (ההערות, אנשי הקשר, השדות המותאמים וכל שאר השדות).
 */
export const matchesClientSearch = (client: Client, query: string): boolean => {
  const keywords = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (keywords.length === 0) return true;
  const text = buildClientSearchText(client);
  return keywords.every(keyword => text.includes(keyword));
};
