import { Client, ClientContact } from '../types';

/**
 * חיפוש לקוח "חכם": במקום השוואת מחרוזת מדויקת, סורק את *כל* השדות בכרטיס
 * (שם, חברה, טלפונים, אימייל, אנשי קשר, מיקום, סוג עסק, הערות, סטטוס ושדות
 * מותאמים) ומדרג התאמות חלקיות, ניקוד, הטיות רבים וטלפון מקוצר.
 */

const STOP_WORDS = new Set([
  'של', 'את', 'על', 'מי', 'זה', 'זו', 'מה', 'עם', 'הוא', 'היא', 'הם', 'הן', 'אנחנו', 'אני',
  'אתה', 'אתם', 'אתן', 'לי', 'לך', 'לו', 'לה', 'לנו', 'הזה', 'הזו', 'האלה', 'אלה',
  'רוצה', 'אפשר', 'צריך', 'צריכה', 'כדאי', 'מומלץ', 'תמליץ', 'תגיד', 'תספר', 'תסביר',
  'בבקשה', 'תודה', 'היי', 'שלום', 'אהלן', 'הכל', 'כל', 'יותר', 'פחות', 'בדיקה', 'טסט',
  'חדש', 'חדשה', 'ישן', 'קודם', 'הבא', 'אחרון', 'שאלות', 'שאלה', 'תשובה', 'עזרה', 'איך',
  'לעזור', 'יכול', 'יכולה', 'היום', 'שיחה', 'שיחות', 'עבודה', 'עסקים', 'בוקר', 'ערב',
  'צהריים', 'טוב', 'טובה', 'למה', 'איפה', 'מתי', 'כמה', 'למי', 'איזה', 'איזו', 'גם', 'רק',
  'אבל', 'או', 'אם', 'כי', 'לא', 'כן', 'יש', 'אין', 'היה', 'הייתה', 'יהיה', 'נראה', 'תראה',
  'תראה', 'יודע', 'יודעת', 'חושב', 'לגבי', 'בנוגע', 'אודות', 'לגביו', 'שלו', 'שלה', 'כרטיס',
  'לקוח', 'לקוחות', 'סוכנות', 'פרטים', 'מידע', 'תן', 'תני', 'הבא', 'עוד'
]);

export const normalizeSearchText = (value?: string): string =>
  (value || '')
    .toLowerCase()
    .replace(/[\u0591-\u05c7]/g, '')
    .replace(/["'`׳״.,;:!?()[\]{}\-_/\\|+*&^%$#@~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** קיצור סיומות עבריות נפוצות (רבים/נקבה) כדי ש"סוכנויות" יתאים ל"סוכנות". */
const stem = (token: string): string => {
  let word = token;
  if (word.length >= 5 && word.endsWith('יות')) word = `${word.slice(0, -3)}ות`;
  if (word.length >= 4 && (word.endsWith('ים') || word.endsWith('ות'))) word = word.slice(0, -2);
  if (word.length >= 4 && word.endsWith('ה')) word = word.slice(0, -1);
  return word;
};

export const searchTokens = (value?: string): string[] =>
  Array.from(
    new Set(
      normalizeSearchText(value)
        .split(' ')
        .filter(token => token.length >= 2 && !STOP_WORDS.has(token))
        .map(stem)
        .filter(token => token.length >= 2)
    )
  );

const digitsOf = (value?: string): string[] => {
  const digits = (value || '').replace(/\D/g, '');
  return digits.length >= 7 ? [digits, digits.length > 9 ? digits.slice(-9) : digits] : [];
};

const contactText = (contacts?: ClientContact[]): string =>
  (contacts || [])
    .filter(Boolean)
    .map(contact => [contact.name, contact.role, contact.phone, contact.email].filter(Boolean).join(' '))
    .join(' ');

const customFieldsText = (client: Client): string =>
  Object.values(client.customFields || {})
    .map(value => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value === 'number' || typeof value === 'boolean') return String(value);
      try {
        return JSON.stringify(value);
      } catch {
        return '';
      }
    })
    .filter(Boolean)
    .join(' ');

interface SearchField {
  label: string;
  weight: number;
  text: string;
}

const cardFields = (client: Client): SearchField[] => [
  { label: 'שם', weight: 10, text: client.name || '' },
  { label: 'חברה', weight: 8, text: `${client.company || ''} ${client.businessType || ''}` },
  { label: 'אימייל', weight: 9, text: client.email || '' },
  { label: 'טלפון', weight: 9, text: `${client.phone || ''} ${client.officePhone || ''}` },
  { label: 'אנשי קשר', weight: 7, text: `${contactText(client.contacts)} ${client.teamContacts || ''} ${client.itContact || ''}` },
  { label: 'מיקום', weight: 4, text: client.location || '' },
  { label: 'סוג קשר / מקור', weight: 3, text: `${client.contactType || ''} ${client.source || ''}` },
  { label: 'הערות', weight: 3, text: `${client.generalNotes || ''} ${client.lastNote || ''}` },
  { label: 'סטטוס', weight: 2, text: `${client.status || ''} ${client.subStatus || ''}` },
  { label: 'אחראי / קבוצה', weight: 2, text: `${client.assignedTo || ''} ${client.group || ''}` },
  { label: 'שדות נוספים', weight: 2, text: `${client.monthlyClaims || ''} ${customFieldsText(client)}` }
];

interface PreparedField {
  label: string;
  weight: number;
  text: string;
  tokens: Set<string>;
}

interface PreparedClient {
  client: Client;
  fields: PreparedField[];
  phones: string[];
}

const prepareClient = (client: Client): PreparedClient => ({
  client,
  phones: Array.from(new Set([
    ...digitsOf(client.phone),
    ...digitsOf(client.officePhone),
    ...(client.contacts || []).flatMap(contact => digitsOf(contact?.phone))
  ])),
  fields: cardFields(client).map(field => {
    const text = normalizeSearchText(field.text);
    return {
      label: field.label,
      weight: field.weight,
      text,
      tokens: new Set(text.split(' ').filter(Boolean).map(stem))
    };
  })
});

const tokenInField = (token: string, field: PreparedField): boolean => {
  if (!token) return false;
  if (field.text.includes(token)) return true;
  for (const fieldToken of field.tokens) {
    if (fieldToken === token) return true;
    if (token.length >= 3 && fieldToken.length >= 3) {
      if (fieldToken.startsWith(token) || token.startsWith(fieldToken)) return true;
    }
  }
  return false;
};

export interface ClientMatch {
  client: Client;
  score: number;
  /** השדות שבהם נמצאה ההתאמה, לתוויות בממשק */
  matchedFields: string[];
  matchedTokens: string[];
}

/**
 * מחזיר את כל הלקוחות שיש להם התאמה כלשהי לשאילתה, מהחזק לחלש.
 * טוקנים נפוצים מאוד (כמו "ביטוח" או "סוכנות" שמופיעים בהמון כרטיסים)
 * מקבלים משקל נמוך, כדי שהמילה המזהה - השם - היא שתקבע.
 */
export const findClientMatches = (clients: Client[], query: string, limit = 8): ClientMatch[] => {
  const raw = (query || '').trim();
  if (!raw || clients.length === 0) return [];

  const tokens = searchTokens(raw);
  const digitsQuery = (raw.match(/\d[\d\s-]{6,}\d/) || [''])[0].replace(/\D/g, '');
  const phoneQuery = digitsQuery.length >= 7 ? digitsQuery.slice(-9) : '';
  if (tokens.length === 0 && !phoneQuery) return [];

  const prepared = clients.map(prepareClient);

  const docFrequency = new Map<string, number>();
  tokens.forEach(token => {
    docFrequency.set(token, prepared.filter(item => item.fields.some(field => tokenInField(token, field))).length);
  });
  const commonCutoff = Math.max(2, Math.floor(prepared.length * 0.08));
  const tokenWeight = (token: string) => ((docFrequency.get(token) || 0) > commonCutoff ? 0.3 : 1);

  const phrase = normalizeSearchText(raw);
  const matches: ClientMatch[] = [];

  prepared.forEach(({ client, fields, phones }) => {
    const matchedFields = new Set<string>();
    const matchedTokens: string[] = [];
    let score = 0;

    if (phoneQuery && phones.some(phone => phone.includes(phoneQuery) || phoneQuery.includes(phone))) {
      score += 100;
      matchedFields.add('טלפון');
    }

    tokens.forEach(token => {
      let bestWeight = 0;
      let bestLabel = '';
      fields.forEach(field => {
        if (field.weight <= bestWeight) return;
        if (tokenInField(token, field)) {
          bestWeight = field.weight;
          bestLabel = field.label;
        }
      });
      if (bestWeight > 0) {
        score += bestWeight * tokenWeight(token);
        matchedFields.add(bestLabel);
        matchedTokens.push(token);
      }
    });

    if (phrase.length >= 4) {
      fields.forEach(field => {
        if (field.weight >= 3 && field.text.includes(phrase)) {
          score += field.weight * 1.5;
          matchedFields.add(field.label);
        }
      });
    }

    if (score >= 6) {
      matches.push({
        client,
        score,
        matchedFields: Array.from(matchedFields),
        matchedTokens
      });
    }
  });

  return matches
    .sort((a, b) => b.score - a.score || (a.client.name || '').localeCompare(b.client.name || '', 'he'))
    .slice(0, limit);
};

export const findClientsForQuery = (clients: Client[], query: string, limit = 8): Client[] =>
  findClientMatches(clients, query, limit).map(match => match.client);
