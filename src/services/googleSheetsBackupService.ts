import { Client, ProductItem, CustomTable } from '../types';
import { db } from './db';

export const CRM_SPREADSHEET_ID = 'DEMO_CRM_SPREADSHEET_ID';
export const CRM_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${CRM_SPREADSHEET_ID}/edit?usp=drivesdk`;

export const PRODUCT_SPREADSHEET_ID = 'DEMO_PRODUCT_SPREADSHEET_ID';
export const PRODUCT_SPREADSHEET_URL = `https://docs.google.com/spreadsheets/d/${PRODUCT_SPREADSHEET_ID}/edit?usp=drivesdk`;

const WEBHOOK_STORAGE_KEY = 'claimai_google_sheets_webhook_url';
const LAST_SYNC_STORAGE_KEY = 'claimai_last_sheets_sync';
const LAST_PULL_STORAGE_KEY = 'claimai_last_sheets_pull';

export const DEFAULT_SHEETS_WEBHOOK_URL = '';

// Deployments of the Apps Script that fail to load (SyntaxError: Identifier 'CFG' has already been declared).
// A URL saved in localStorage from an older session would otherwise keep pointing at a dead deployment.
const DEAD_SHEETS_WEBHOOK_URLS = [
  '',
];

export const getSheetsWebhookUrl = (): string => {
  const stored = localStorage.getItem(WEBHOOK_STORAGE_KEY)?.trim();
  if (stored && DEAD_SHEETS_WEBHOOK_URLS.includes(stored)) {
    localStorage.setItem(WEBHOOK_STORAGE_KEY, DEFAULT_SHEETS_WEBHOOK_URL);
    return DEFAULT_SHEETS_WEBHOOK_URL;
  }
  return stored || (import.meta as any).env?.VITE_GOOGLE_SHEETS_WEBHOOK_URL || DEFAULT_SHEETS_WEBHOOK_URL;
};

export const setSheetsWebhookUrl = (url: string) => {
  if (url && url.trim()) {
    localStorage.setItem(WEBHOOK_STORAGE_KEY, url.trim());
  } else {
    localStorage.removeItem(WEBHOOK_STORAGE_KEY);
  }
};

export const getLastSheetsSyncTime = (): string | null => {
  return localStorage.getItem(LAST_SYNC_STORAGE_KEY);
};

export const getLastSheetsPullTime = (): string | null => {
  return localStorage.getItem(LAST_PULL_STORAGE_KEY);
};

export const formatLeadDate = (val?: string): string => {
  if (!val) return '';
  const trimmed = val.trim();
  if (trimmed.includes('T') && (trimmed.endsWith('Z') || trimmed.includes('+'))) {
    try {
      const d = new Date(trimmed);
      if (!isNaN(d.getTime())) {
        const day = d.getDate();
        const month = d.getMonth() + 1;
        const year = d.getFullYear();
        const hours = d.getHours();
        const minutes = d.getMinutes();
        if (hours === 0 && minutes === 0) {
          return `${day}.${month}.${year}`;
        }
        return `${day}.${month}.${year} ${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
      }
    } catch {}
  }
  return trimmed;
};

// Exact column headers matching Claimai_CRM spreadsheet - Sheet 'ראשי'
export const CRM_EXACT_HEADERS = [
  'ID',
  'שם איש קשר',
  'חברה / עסק',
  'סוג עסק',
  'סטטוס',
  'סטטוס משני',
  'אחראי',
  'קבוצה',
  'טמפרטורה',
  'עדיפות',
  'דורש טיפול',
  'טלפון',
  'אימייל',
  'אנשי צוות (שם + טלפון)',
  'מחשוב (שם + טלפון)',
  'מיקום',
  'מקור הגעה',
  'תביעות בחודש',
  'תאריך כניסה',
  'מעקב / פגישה הבאה',
  'מגע אחרון',
  'ימים ממגע',
  'בסטטוס מאז',
  'ימים בסטטוס',
  'הערה אחרונה',
  '➕ הערה חדשה',
  'סוג מגע',
  'מידע מהרשת (אוטו׳)',
  'סוג שזוהה (אוטו׳)',
  'הערות כלליות',
  'עודכן ע"י',
  'עודכן בתאריך',
  'הערות מדוח לאייל (אוטו׳)'
];

// Map a Client object to exact array matching Claimai_CRM row (ראשי)
export const mapClientToCrmSheetRow = (c: Client): (string | number | boolean)[] => {
  return [
    c.id || '',
    c.name || '',
    c.company || '',
    c.businessType || '',
    c.status || '',
    c.subStatus || '',
    c.assignedTo || '',
    c.group || '',
    c.temperature || '',
    c.priority || '',
    c.requiresAttention ? 'כן' : '',
    c.phone || '',
    c.email || '',
    c.teamContacts || '',
    c.itContact || '',
    c.location || '',
    c.source || '',
    c.monthlyClaims || '',
    c.createdDate || '',
    c.nextFollowUpDate || '',
    c.lastContactDate || '',
    '', // ימים ממגע (מחושב בגוגל שיטס)
    c.statusSince || '',
    '', // ימים בסטטוס (מחושב בגוגל שיטס)
    c.lastNote || '',
    '', // ➕ הערה חדשה
    c.contactType || '',
    '', // מידע מהרשת
    '', // סוג שזוהה
    c.generalNotes || '',
    c.updatedBy || 'Control Center',
    c.updatedDate || new Date().toISOString().slice(0, 10),
    c.customFields?.notesForEyal || ''
  ];
};

// Exact column headers matching Sheet 'לידים חדשים'
export const NEW_LEADS_EXACT_HEADERS = [
  'שם הלקוח',
  'טלפון',
  'מועד השארת פרטים',
  'חברה',
  'אימייל',
  'מיקום',
  'טלפון מחשוב',
  'טלפונים צוות',
  'הערות',
  'פגישה קרובה',
  'שיחה אחרונה',
  'סיבה',
  'סטטוס',
  'תזמן פגישה'
];

export const mapClientToNewLeadRow = (c: Client): (string | number | boolean)[] => {
  return [
    c.name || '',
    c.phone || '',
    c.createdDate || c.customFields?.leadDate || '',
    c.company || '',
    c.email || '',
    c.location || '',
    c.itContact || '',
    c.teamContacts || '',
    c.generalNotes || '',
    c.nextFollowUpDate || '',
    c.lastNote || '',
    c.subStatus || '',
    c.status || '',
    c.customFields?.scheduleUrl || '📅 תזמן ביומן'
  ];
};

export const mapNewLeadRowToClient = (row: any[], fallbackId?: string): Client | null => {
  if (!row || (!row[0] && !row[1])) return null;
  const name = String(row[0] || '').trim();
  const phone = String(row[1] || '').trim();
  if (name === 'שם הלקוח' || phone === 'טלפון') return null;

  const leadDate = String(row[2] || '').trim();
  const company = String(row[3] || '').trim();
  const email = String(row[4] || '').trim();
  const location = String(row[5] || '').trim();
  const itContact = String(row[6] || '').trim();
  const teamContacts = String(row[7] || '').trim();
  const generalNotes = String(row[8] || '').trim();
  const nextMeeting = String(row[9] || '').trim();
  const lastCall = String(row[10] || '').trim();
  const subStatus = String(row[11] || '').trim();
  const status = String(row[12] || '').trim();
  const scheduleUrl = String(row[13] || '').trim();

  return {
    id: fallbackId || `lead_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: name || 'ללא שם',
    company,
    businessType: 'אחר',
    status: status || "1'st Lead",
    subStatus,
    assignedTo: '',
    group: 'לידים חדשים',
    temperature: (status.toLowerCase().includes('meeting') || nextMeeting) ? '🔥 חם' : 'רגיל',
    priority: '5',
    requiresAttention: status.toLowerCase().includes('urgent') || status.includes('דחוף'),
    phone,
    email,
    teamContacts,
    itContact,
    location,
    source: 'גוגל שיטס - לידים חדשים',
    monthlyClaims: '',
    createdDate: leadDate || new Date().toISOString().slice(0, 10),
    nextFollowUpDate: nextMeeting,
    lastContactDate: '',
    statusSince: '',
    lastNote: lastCall,
    generalNotes,
    contactType: '',
    updatedBy: 'Google Sheets לידים חדשים',
    updatedDate: new Date().toISOString().slice(0, 10),
    customFields: {
      leadDate,
      scheduleUrl
    }
  };
};

// Map a row array from 'ראשי' back to a Client object
export const mapSheetRowToClient = (row: any[]): Client | null => {
  if (!row || !row[0]) return null;
  const id = String(row[0]).trim();
  if (!id || id.toLowerCase() === 'id') return null;

  const requiresAttentionRaw = String(row[10] || '').trim();
  const requiresAttention = requiresAttentionRaw.toLowerCase() === 'כן' || 
    requiresAttentionRaw.toLowerCase() === 'true' || 
    requiresAttentionRaw.includes('דחוף') ||
    requiresAttentionRaw.includes('ימים');

  return {
    id,
    name: String(row[1] || '').trim(),
    company: String(row[2] || '').trim(),
    businessType: String(row[3] || '').trim(),
    status: String(row[4] || '1\'st Lead').trim(),
    subStatus: String(row[5] || '').trim(),
    assignedTo: String(row[6] || '').trim(),
    group: String(row[7] || '').trim(),
    temperature: String(row[8] || '').trim(),
    priority: String(row[9] || '5').trim(),
    requiresAttention,
    phone: String(row[11] || '').trim(),
    email: String(row[12] || '').trim(),
    teamContacts: String(row[13] || '').trim(),
    itContact: String(row[14] || '').trim(),
    location: String(row[15] || '').trim(),
    source: String(row[16] || '').trim(),
    monthlyClaims: String(row[17] || '').trim(),
    createdDate: String(row[18] || '').trim(),
    nextFollowUpDate: String(row[19] || '').trim(),
    lastContactDate: String(row[20] || '').trim(),
    statusSince: String(row[22] || '').trim(),
    lastNote: String(row[24] || '').trim(),
    contactType: String(row[26] || '').trim(),
    generalNotes: String(row[29] || '').trim(),
    updatedBy: String(row[30] || 'Google Sheets').trim(),
    updatedDate: String(row[31] || new Date().toISOString().slice(0, 10)).trim(),
    customFields: {
      notesForEyal: String(row[32] || '').trim()
    }
  };
};

// Map a row from 'דוח לקוחות ללא תיקים'
export const mapNoCasesRowToRecord = (row: any[]): Record<string, any> | null => {
  if (!row || !row[0]) return null;
  const id = String(row[0]).trim();
  if (!id || id.toLowerCase() === 'id' || id === 'מזהה משתמש') return null;

  const firstName = String(row[1] || '').trim();
  const lastName = String(row[2] || '').trim();
  const fullName = [firstName, lastName].filter(Boolean).join(' ');

  return {
    id,
    fullName: fullName || String(row[1] || '').trim(),
    email: String(row[3] || '').trim(),
    companyName: String(row[13] || '').trim(),
    companyPhone: String(row[14] || '').trim(),
    caseCount: Number(row[6]) || 0,
    plan: String(row[7] || 'Free Trial').trim(),
    role: String(row[5] || 'משתמש').trim(),
    authMethod: String(row[4] || 'local').trim(),
    trialDaysLeft: Number(row[8]) || 0,
    notes: String(row[15] || '').trim(),
    createdAt: String(row[16] || '').trim()
  };
};

export const mapRecordToNoCasesRow = (r: Record<string, any>): any[] => {
  const parts = String(r.fullName || '').trim().split(' ');
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ') || '';

  return [
    r.id || '',
    firstName,
    lastName,
    r.email || '',
    r.authMethod || 'local',
    r.role || 'משתמש',
    String(r.caseCount ?? 0),
    r.plan || 'Free Trial',
    String(r.trialDaysLeft ?? 0),
    '0',
    '0.00%',
    'Yes',
    '0',
    r.companyName || '',
    r.companyPhone || '',
    r.notes || '',
    r.createdAt || '1.1.2026'
  ];
};

// Map Product Item to Row (Fixes & Bugs or Product Roadmap)
export const mapProductItemToSheetRow = (item: ProductItem): any[] => {
  return [
    item.id,
    item.client || '',
    item.type || (item.category === 'bug' ? 'Bug' : 'Feature'),
    item.module || '',
    item.title || '',
    item.description || '',
    item.priority || 'Medium',
    item.status || 'Open',
    item.owner || 'Dev Team',
    item.reportedBy || '',
    item.source || '',
    item.release || '',
    item.openedDate || '',
    item.targetDate || '',
    item.completedDate || '',
    String(item.daysOpen || 0),
    item.health || '🟢 On track',
    new Date().toLocaleDateString('he-IL'),
    'Control Center'
  ];
};

// Map Sheet Row to Product Item
export const mapSheetRowToProductItem = (row: any[], defaultCategory: 'bug' | 'roadmap'): ProductItem | null => {
  if (!row || !row[0]) return null;
  const id = String(row[0]).trim();
  if (!id || id.toLowerCase() === 'id' || id.includes('FIXES') || id.includes('ROADMAP')) return null;

  const category = (id.startsWith('FX') || defaultCategory === 'bug') ? 'bug' : 'roadmap';

  return {
    id,
    category,
    client: String(row[1] || '').trim(),
    type: String(row[2] || (category === 'bug' ? 'Bug' : 'Feature')).trim(),
    module: String(row[3] || '').trim(),
    title: String(row[4] || '').trim(),
    description: String(row[5] || '').trim(),
    priority: (String(row[6] || 'Medium').trim() as any),
    status: (String(row[7] || 'Open').trim() as any),
    owner: String(row[8] || '').trim(),
    reportedBy: String(row[9] || '').trim(),
    source: String(row[10] || '').trim(),
    release: String(row[11] || '').trim(),
    openedDate: String(row[12] || '').trim(),
    targetDate: String(row[13] || '').trim(),
    completedDate: String(row[14] || '').trim(),
    daysOpen: Number(row[15]) || 0,
    health: (String(row[16] || '🟢 On track').trim() as any),
    notes: String(row[17] || '').trim()
  };
};

const csvSafe = (raw: unknown): string => {
  const s = String(raw || '');
  const guarded = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${guarded.replace(/"/g, '""')}"`;
};

// Generate CSV for Claimai_CRM
export const generateCrmSheetCSV = (clients: Client[]): string => {
  const headerLine = CRM_EXACT_HEADERS.map(h => csvSafe(h)).join(',');
  const rowLines = clients.map(c => {
    const row = mapClientToCrmSheetRow(c);
    return row.map(val => csvSafe(val)).join(',');
  });

  return '\uFEFF' + [headerLine, ...rowLines].join('\n');
};

// Generate CSV for 'לידים חדשים'
export const generateNewLeadsSheetCSV = (clients: Client[]): string => {
  const headerLine = NEW_LEADS_EXACT_HEADERS.map(h => csvSafe(h)).join(',');
  const rowLines = clients.map(c => {
    const row = mapClientToNewLeadRow(c);
    return row.map(val => csvSafe(val)).join(',');
  });

  return '\uFEFF' + [headerLine, ...rowLines].join('\n');
};

// Generate CSV for CLAIMAI | Product & Delivery Control
export const generateProductSheetCSV = (items: ProductItem[]): string => {
  const headers = [
    'מזהה',
    'קטגוריה',
    'לקוח',
    'סוג',
    'מודול',
    'כותרת',
    'תיאור',
    'עדיפות',
    'סטטוס',
    'אחראי',
    'דווח ע"י',
    'מקור',
    'גרסה',
    'תאריך פתיחה',
    'תאריך יעד',
    'תאריך סיום',
    'ימים פתוח',
    'בריאות',
    'הערות'
  ];

  const headerLine = headers.map(h => csvSafe(h)).join(',');
  const rowLines = items.map(item => [
    item.id,
    item.category === 'bug' ? 'תקלה / באג' : 'רודמאפ',
    item.client || '',
    item.type || '',
    item.module || '',
    item.title || '',
    item.description || '',
    item.priority || '',
    item.status || '',
    item.owner || '',
    item.reportedBy || '',
    item.source || '',
    item.release || '',
    item.openedDate || '',
    item.targetDate || '',
    item.completedDate || '',
    String(item.daysOpen || 0),
    item.health || '',
    item.notes || ''
  ].map(val => csvSafe(val)).join(','));

  return '\uFEFF' + [headerLine, ...rowLines].join('\n');
};

// Trigger download in browser
export const downloadCSV = (content: string, filename: string) => {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// Push to Google Sheets (Webhook)
export const syncToGoogleSheetsWebhook = async (customUrl?: string): Promise<{ success: boolean; message: string; rowsPushed?: number }> => {
  const webhookUrl = customUrl || getSheetsWebhookUrl();
  if (!webhookUrl) {
    return {
      success: false,
      message: 'לא הוגדר URL של Webhook עבור Google Sheets. הזן את כתובת ה-Apps Script בהגדרות.'
    };
  }

  try {
    const [clients, productItems, customTables] = await Promise.all([
      db.clients.toArray(),
      db.productItems.toArray(),
      db.customTables.toArray()
    ]);

    const noCasesTable = customTables.find(t => t.id === 'table-no-cases');
    const noCasesRows = noCasesTable ? noCasesTable.rows.map(mapRecordToNoCasesRow) : [];

    const bugs = productItems.filter(p => p.category === 'bug').map(mapProductItemToSheetRow);
    const roadmap = productItems.filter(p => p.category === 'roadmap').map(mapProductItemToSheetRow);

    const payload = {
      action: 'push_all',
      timestamp: new Date().toISOString(),
      crmSpreadsheetId: CRM_SPREADSHEET_ID,
      productSpreadsheetId: PRODUCT_SPREADSHEET_ID,
      clientsCount: clients.length,
      productCount: productItems.length,
      noCasesCount: noCasesRows.length,
      newLeads: clients.map(mapClientToNewLeadRow),
      clients: clients.map(mapClientToCrmSheetRow),
      noCasesRows: noCasesRows,
      bugs: bugs,
      roadmap: roadmap,
      productItems
    };

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8' // Text/plain avoids CORS preflight blocks
      },
      body: JSON.stringify(payload)
    });

    const now = new Date().toISOString();
    localStorage.setItem(LAST_SYNC_STORAGE_KEY, now);

    return {
      success: true,
      message: `סנכרון מלא לגוגל שיטס נשלח בהצלחה! (${clients.length} לקוחות כולל הערות מלאות ב'ראשי', ${noCasesRows.length} ב'דוח ללא תיקים', ו-${productItems.length} פיתוחים/באגים).`,
      rowsPushed: clients.length + noCasesRows.length + productItems.length
    };
  } catch (err: any) {
    console.error('Google Sheets sync error:', err);
    return {
      success: false,
      message: `שגיאה בשליחת הסנכרון לגוגל שיטס: ${err.message || err}`
    };
  }
};

// Pull from Google Sheets (Two-Way Sync)
export const pullFromGoogleSheetsWebhook = async (customUrl?: string): Promise<{
  success: boolean;
  message: string;
  clientsUpdated?: number;
  noCasesUpdated?: number;
  productsUpdated?: number;
}> => {
  const webhookUrl = customUrl || getSheetsWebhookUrl();
  if (!webhookUrl) {
    return {
      success: false,
      message: 'לא הוגדר URL של Webhook עבור Google Sheets.'
    };
  }

  try {
    const fetchUrl = `${webhookUrl}?action=pull_all&t=${Date.now()}`;
    const res = await fetch(fetchUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json'
      }
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }

    const data = await res.json();
    let clientsUpdated = 0;
    let noCasesUpdated = 0;
    let productsUpdated = 0;

    // 1. Process 'לידים חדשים' sheet rows (primary customer notes & documentation)
    if (data.newLeads && Array.isArray(data.newLeads) && data.newLeads.length > 0) {
      const existingClients = await db.clients.toArray();
      const clientMap = new Map<string, Client>();
      existingClients.forEach(c => {
        if (c.phone) clientMap.set(c.phone.replace(/\D/g, ''), c);
        if (c.email) clientMap.set(c.email.trim().toLowerCase(), c);
        if (c.name) clientMap.set(c.name.trim().toLowerCase(), c);
      });

      const updatedOrNewClients: Client[] = [];
      let idx = 1300;
      for (const row of data.newLeads) {
        const lead = mapNewLeadRowToClient(row, `L${idx++}`);
        if (!lead) continue;
        const normP = (lead.phone || '').replace(/\D/g, '');
        const normE = (lead.email || '').trim().toLowerCase();
        const normN = (lead.name || '').trim().toLowerCase();
        const match = (normP && clientMap.get(normP)) || (normE && clientMap.get(normE)) || (normN && clientMap.get(normN));

        if (match) {
          const merged: Client = {
            ...match,
            createdDate: lead.createdDate || match.createdDate,
            nextFollowUpDate: lead.nextFollowUpDate || match.nextFollowUpDate,
            lastNote: lead.lastNote || match.lastNote,
            generalNotes: lead.generalNotes || match.generalNotes,
            location: lead.location || match.location,
            itContact: lead.itContact || match.itContact,
            teamContacts: lead.teamContacts || match.teamContacts,
            company: lead.company || match.company,
            status: lead.status || match.status,
            subStatus: lead.subStatus || match.subStatus,
            updatedDate: new Date().toISOString().slice(0, 10),
            updatedBy: 'Google Sheets לידים חדשים'
          };
          updatedOrNewClients.push(merged);
        } else {
          updatedOrNewClients.push(lead);
        }
      }

      if (updatedOrNewClients.length > 0) {
        await db.clients.bulkPut(updatedOrNewClients);
        clientsUpdated = Math.max(clientsUpdated, updatedOrNewClients.length);
      }
    }

    // 2. Process 'ראשי' sheet rows (includes notes)
    if (data.clients && Array.isArray(data.clients) && data.clients.length > 0) {
      const currentClients = await db.clients.toArray();
      const currentMap = new Map<string, Client>();
      currentClients.forEach(c => currentMap.set(c.id, c));

      const incomingClients: Client[] = [];
      for (const row of data.clients) {
        const client = mapSheetRowToClient(row);
        if (client) {
          const existing = currentMap.get(client.id);
          if (existing) {
            incomingClients.push({
              ...existing,
              ...client,
              createdDate: formatLeadDate(client.createdDate || existing.createdDate),
              nextFollowUpDate: client.nextFollowUpDate || existing.nextFollowUpDate,
              lastNote: client.lastNote || existing.lastNote,
              generalNotes: client.generalNotes || existing.generalNotes,
              location: client.location || existing.location,
              teamContacts: client.teamContacts || existing.teamContacts,
              itContact: client.itContact || existing.itContact
            });
          } else {
            incomingClients.push({
              ...client,
              createdDate: formatLeadDate(client.createdDate)
            });
          }
        }
      }

      if (incomingClients.length > 0) {
        await db.clients.bulkPut(incomingClients);
        clientsUpdated = Math.max(clientsUpdated, incomingClients.length);
      }
    }

    // 2. Process 'דוח לקוחות ללא תיקים' sheet rows
    if (data.noCases && Array.isArray(data.noCases) && data.noCases.length > 0) {
      const incomingRows: Record<string, any>[] = [];
      for (const row of data.noCases) {
        const rec = mapNoCasesRowToRecord(row);
        if (rec) {
          incomingRows.push(rec);
        }
      }

      if (incomingRows.length > 0) {
        let existingTable = await db.customTables.get('table-no-cases');
        if (existingTable) {
          existingTable.rows = incomingRows;
          existingTable.updatedAt = new Date().toISOString();
          await db.customTables.put(existingTable);
        } else {
          await db.customTables.put({
            id: 'table-no-cases',
            name: 'דוח לקוחות ללא תיקים',
            description: 'דוח לקוחות ומשתמשים רשומים במערכת ClaimAI ללא תיקים פעילים או בבדיקה',
            category: 'users',
            columns: [
              { key: 'id', label: 'מזהה משתמש', type: 'string' },
              { key: 'fullName', label: 'שם מלא', type: 'string' },
              { key: 'email', label: 'אימייל', type: 'email' },
              { key: 'companyName', label: 'שם חברה / עסק', type: 'string' },
              { key: 'companyPhone', label: 'טלפון חברה', type: 'phone' },
              { key: 'caseCount', label: 'תביעות במערכת', type: 'number' },
              { key: 'plan', label: 'מסלול', type: 'badge' },
              { key: 'role', label: 'תפקיד', type: 'string' },
              { key: 'authMethod', label: 'שיטת התחברות', type: 'string' },
              { key: 'trialDaysLeft', label: 'ימי ניסיון שנותרו', type: 'number' },
              { key: 'notes', label: 'סטטוס / הערות מעקב', type: 'string' },
              { key: 'createdAt', label: 'תאריך הצטרפות', type: 'date' }
            ],
            rows: incomingRows,
            createdAt: '2026-11-19',
            updatedAt: new Date().toISOString()
          });
        }
        noCasesUpdated = incomingRows.length;
      }
    }

    // 3. Process Product Items (Fixes & Bugs + Product Roadmap)
    const incomingProducts: ProductItem[] = [];
    if (data.bugs && Array.isArray(data.bugs)) {
      for (const row of data.bugs) {
        const item = mapSheetRowToProductItem(row, 'bug');
        if (item) incomingProducts.push(item);
      }
    }
    if (data.roadmap && Array.isArray(data.roadmap)) {
      for (const row of data.roadmap) {
        const item = mapSheetRowToProductItem(row, 'roadmap');
        if (item) incomingProducts.push(item);
      }
    }
    if (incomingProducts.length > 0) {
      await db.productItems.bulkPut(incomingProducts);
      productsUpdated = incomingProducts.length;
    }

    const now = new Date().toISOString();
    localStorage.setItem(LAST_PULL_STORAGE_KEY, now);

    return {
      success: true,
      message: `סנכרון משיכה הצליח! עודכנו ${clientsUpdated} לקוחות ב'ראשי', ${noCasesUpdated} ב'דוח ללא תיקים' ו-${productsUpdated} פיתוחים/באגים כולל הערות עדכניות.`,
      clientsUpdated,
      noCasesUpdated,
      productsUpdated
    };
  } catch (err: any) {
    console.error('Google Sheets pull error:', err);
    return {
      success: false,
      message: `שגיאה במשיכת נתונים מגוגל שיטס: ${err.message || err}`
    };
  }
};

// Background debounced auto-sync (Push on edit)
let autoSyncTimer: any = null;
export const triggerGoogleSheetsAutoSync = (delayMs: number = 3000) => {
  const webhookUrl = getSheetsWebhookUrl();
  if (!webhookUrl) return; // Silent if no webhook configured

  if (autoSyncTimer) {
    clearTimeout(autoSyncTimer);
  }

  autoSyncTimer = setTimeout(async () => {
    try {
      await syncToGoogleSheetsWebhook();
    } catch (e) {
      console.warn('Auto-sync to Google Sheets failed in background:', e);
    }
  }, delayMs);
};

// Combined Apps Script Add-on Code with Full Note History & Activity Log Synchronization
export const GOOGLE_APPS_SCRIPT_WEBHOOK_EXTENSION = `
/* ===================================================================
 * תוסף סנכרון דו-כיווני חי למערכת ClaimAI Control Center (Web App API)
 * מסנכרן לקוחות, הערות מלאות, יומן פעילות, דוח ללא תיקים ומוצר/באגים
 * =================================================================== */

function doGet(e) {
  try {
    var params = (e && e.parameter) ? e.parameter : {};

    // 0.-1 בדיקת הרשאת Gmail מהאפליקציה (action=auth_check) — קריאה בלבד, לא נשלח מייל
    if (params.action === 'auth_check') {
      try {
        var gmailAliases = GmailApp.getAliases();
        return ContentService.createTextOutput(JSON.stringify({
          status: "success",
          action: "auth_check",
          gmailAuthorized: true,
          aliases: gmailAliases,
          user: Session.getEffectiveUser().getEmail()
        })).setMimeType(ContentService.MimeType.JSON);
      } catch (gmailErr) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          action: "auth_check",
          gmailAuthorized: false,
          error: gmailErr.toString()
        })).setMimeType(ContentService.MimeType.JSON);
      }
    }

    // 0.-0 דוח יומי לאייל (action=daily_report[&dryRun=1]) — GET, לא כותב לגיליון
    if (params.action === 'daily_report') {
      try {
        return ContentService.createTextOutput(JSON.stringify(sendDailyReportToEyal(params.dryRun === '1')))
          .setMimeType(ContentService.MimeType.JSON);
      } catch (dailyErr) {
        return ContentService.createTextOutput(JSON.stringify({
          status: "error",
          action: "daily_report",
          error: dailyErr.toString()
        })).setMimeType(ContentService.MimeType.JSON);
      }
    }

    // 0. גיליון היסטוריית הערות לקוחות (action=notes_history&spreadsheetId=...&gid=...)
    if (params.action === 'notes_history') {
      var notesSs = params.spreadsheetId
        ? SpreadsheetApp.openById(String(params.spreadsheetId))
        : SpreadsheetApp.getActiveSpreadsheet();
      var noteSheet = null;
      var allSheets = notesSs.getSheets();
      if (params.gid) {
        for (var si = 0; si < allSheets.length; si++) {
          if (String(allSheets[si].getSheetId()) === String(params.gid)) {
            noteSheet = allSheets[si];
            break;
          }
        }
      }
      if (!noteSheet) noteSheet = allSheets[0];

      var noteValues = [];
      if (noteSheet && noteSheet.getLastRow() >= 1 && noteSheet.getLastColumn() >= 1) {
        noteValues = noteSheet.getRange(1, 1, noteSheet.getLastRow(), noteSheet.getLastColumn()).getValues();
      }

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        sheetName: noteSheet ? noteSheet.getName() : "",
        notesHistoryCount: noteValues.length,
        notesHistory: noteValues
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    
    // 1. קריאת גליון "לידים חדשים" (הגליון המרכזי לתיעוד והערות לקוחות)
    var newLeadsSheet = ss.getSheetByName("לידים חדשים");
    var newLeads = [];
    if (newLeadsSheet) {
      var lastRowLeads = newLeadsSheet.getLastRow();
      var lastColLeads = newLeadsSheet.getLastColumn();
      if (lastRowLeads >= 2 && lastColLeads >= 1) {
        newLeads = newLeadsSheet.getRange(2, 1, lastRowLeads - 1, lastColLeads).getValues();
      }
    }

    // 2. קריאת גליון "ראשי"
    var mainSheet = ss.getSheetByName(CFG.MAIN) || ss.getSheetByName("ראשי") || ss.getActiveSheet();
    var lastRowMain = mainSheet.getLastRow();
    var lastColMain = mainSheet.getLastColumn();
    var clients = [];
    if (lastRowMain >= 2 && lastColMain >= 1) {
      clients = mainSheet.getRange(2, 1, lastRowMain - 1, lastColMain).getValues();
    }
    
    // 3. קריאת גליון "דוח לקוחות ללא תיקים"
    var noCasesSheet = ss.getSheetByName("דוח לקוחות ללא תיקים");
    var noCases = [];
    if (noCasesSheet) {
      var lastRowNoCases = noCasesSheet.getLastRow();
      var lastColNoCases = noCasesSheet.getLastColumn();
      if (lastRowNoCases >= 1 && lastColNoCases >= 1) {
        noCases = noCasesSheet.getRange(1, 1, lastRowNoCases, lastColNoCases).getValues();
      }
    }

    // 4. קריאת באגים ופיתוחים מגליון המוצר
    var bugs = [];
    var roadmap = [];
    var prodSheetId = "DEMO_PRODUCT_SPREADSHEET_ID";
    try {
      var prodSs = SpreadsheetApp.openById(prodSheetId);
      var bugSheet = prodSs.getSheetByName("Fixes & Bugs");
      if (bugSheet && bugSheet.getLastRow() >= 3) {
        bugs = bugSheet.getRange(3, 1, bugSheet.getLastRow() - 2, 19).getValues();
      }
      var rmSheet = prodSs.getSheetByName("Product Roadmap");
      if (rmSheet && rmSheet.getLastRow() >= 3) {
        roadmap = rmSheet.getRange(3, 1, rmSheet.getLastRow() - 2, 19).getValues();
      }
    } catch (pe) {
      console.warn("Product sheet read skipped in doGet:", pe);
    }
    
    var response = {
      status: "success",
      timestamp: new Date().toISOString(),
      newLeadsCount: newLeads.length,
      clientsCount: clients.length,
      noCasesCount: noCases.length,
      bugsCount: bugs.length,
      roadmapCount: roadmap.length,
      newLeads: newLeads,
      clients: clients,
      noCases: noCases,
      bugs: bugs,
      roadmap: roadmap
    };
    
    return ContentService.createTextOutput(JSON.stringify(response))
      .setMimeType(ContentService.MimeType.JSON);
      
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    var raw = e.postData.contents;
    var data = JSON.parse(raw);

    // 0.1 יומן Google — שליפת האירועים בטווח תאריכים (action=calendar_list)
    if (data.action === "calendar_list") {
      var calStart = data.start ? new Date(data.start) : new Date();
      var calEnd = data.end ? new Date(data.end) : new Date(calStart.getTime() + 24 * 60 * 60 * 1000);
      var myCal = CalendarApp.getDefaultCalendar();
      var myEmail = Session.getEffectiveUser().getEmail();
      var calEvents = CalendarApp.getEvents(calStart, calEnd).map(function (ev) {
        return {
          id: String(ev.getId()),
          title: ev.getTitle() || "(ללא כותרת)",
          description: ev.getDescription() || "",
          location: ev.getLocation() || "",
          start: ev.getStartTime().toISOString(),
          end: ev.getEndTime().toISOString(),
          allDay: ev.isAllDayEvent(),
          htmlLink: "",
          meetLink: "",
          attendees: ev.getGuestList().map(function (g) { return g.getEmail(); }),
          organizer: myEmail
        };
      });
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        action: "calendar_list",
        eventsCount: calEvents.length,
        events: calEvents
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0.2 יומן Google — יצירת תזכורת/פגישה (action=calendar_create)
    if (data.action === "calendar_create") {
      var myCal2 = CalendarApp.getDefaultCalendar();
      var evTitle = String(data.title || "תזכורת");
      var evDesc = String(data.description || "");
      var evLoc = String(data.location || "");
      var created = null;
      if (data.allDay) {
        created = myCal2.createAllDayEvent(evTitle, new Date(data.start), new Date(data.end));
        created.setDescription(evDesc);
        created.setLocation(evLoc);
      } else {
        var guestList = (data.attendees || []).filter(function (g) { return String(g).indexOf("@") > 0; });
        var createOptions = { description: evDesc, location: evLoc };
        if (guestList.length > 0) {
          createOptions.guests = guestList.join(",");
          createOptions.sendInvites = data.sendInvites !== false;
        }
        created = myCal2.createEvent(evTitle, new Date(data.start), new Date(data.end), createOptions);
      }
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        action: "calendar_create",
        event: {
          id: String(created.getId()),
          title: created.getTitle(),
          description: created.getDescription() || "",
          location: created.getLocation() || "",
          start: created.getStartTime().toISOString(),
          end: created.getEndTime().toISOString(),
          allDay: created.isAllDayEvent(),
          htmlLink: "",
          meetLink: "",
          attendees: created.getGuestList().map(function (g) { return g.getEmail(); }),
          organizer: Session.getEffectiveUser().getEmail()
        }
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // 0.0 הוספת הערה חדשה מהאפליקציה אל לשונית «ראשי» בגיליון ההערות (action=append_note)
    if (data.action === "append_note") {
      var noteSs = data.spreadsheetId
        ? SpreadsheetApp.openById(String(data.spreadsheetId))
        : SpreadsheetApp.getActiveSpreadsheet();
      var noteSheet = null;
      var allSheets = noteSs.getSheets();
      if (data.gid) {
        for (var nsi = 0; nsi < allSheets.length; nsi++) {
          if (String(allSheets[nsi].getSheetId()) === String(data.gid)) {
            noteSheet = allSheets[nsi];
            break;
          }
        }
      }
      if (!noteSheet) noteSheet = allSheets[0];

      var nowD = new Date();
      var dateStr = nowD.getDate() + "." + (nowD.getMonth() + 1) + "." + nowD.getFullYear() +
        " " + nowD.getHours() + ":" + ("0" + nowD.getMinutes()).slice(-2);
      var line = String(data.noteLine || "").trim();
      var hasDate = /\\d{1,2}[\\./]\\d{1,2}[\\./]\\d{4}/.test(line);
      var rowToAppend = hasDate
        ? [line]
        : [dateStr + " | " + (data.clientName || "") + (data.company ? " · " + data.company : "") + " | 👤 " + (data.author || "Control Center") + " | " + line];
      noteSheet.appendRow(rowToAppend);

      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        appended: true,
        sheetName: noteSheet.getName(),
        row: noteSheet.getLastRow(),
        timestamp: nowD.toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 0. שליחת מייל לאייל מתוך כרטיס לקוח
    if (data.action === "send_email") {
      var recipient = data.to || "exec@demo.example";
      var sender = data.from || "admin@demo.example";
      var replyTo = data.replyTo || sender;
      var subject = data.subject || "עדכון חשוב מכרטיס לקוח";
      var plainBody = data.body || "";
      var htmlBody = data.htmlBody || undefined;

      // שליחה מהכתובת האישית (דורש שהכתובת תוגדר כ-alias ב-Gmail של בעל הסקריפט)
      try {
        GmailApp.sendEmail(recipient, subject, plainBody, {
          htmlBody: htmlBody,
          from: sender,
          replyTo: replyTo,
          name: "אביב אשכנזי · ClaimAI"
        });
      } catch (aliasErr) {
        // אין alias מוגדר — שליחה מחשבון ה-Gmail שמריץ את הסקריפט (החשבון של אביב)
        GmailApp.sendEmail(recipient, subject, plainBody, {
          htmlBody: htmlBody,
          replyTo: replyTo,
          name: "אביב אשכנזי · ClaimAI"
        });
      }
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        emailSent: true,
        sentFrom: sender,
        message: "Email sent to " + recipient + " from " + sender + " successfully!",
        timestamp: new Date().toISOString()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var updatedClients = 0;
    var updatedNoCases = 0;
    var updatedBugs = 0;
    var updatedRoadmap = 0;
    var newNotesRecorded = 0;

    // 1. עדכון גליון "לידים חדשים" (תיעוד לקוחות)
    if (data.newLeads && data.newLeads.length > 0) {
      var leadsSheet = ss.getSheetByName("לידים חדשים");
      if (leadsSheet) {
        var leadsRows = data.newLeads;
        var numCols = leadsRows[0].length;
        leadsSheet.getRange(2, 1, leadsRows.length, numCols).setValues(leadsRows);
        updatedClients = Math.max(updatedClients, leadsRows.length);
      }
    }

    // 2. עדכון גליון "ראשי" והערות
    if (data.clients && data.clients.length > 0) {
      var sheet = ss.getSheetByName(CFG.MAIN) || ss.getSheetByName("ראשי") || ss.getActiveSheet();
      var rows = data.clients;
      var numCols = rows[0].length;
      
      // קריאת הערכים הקיימים לצורך זיהוי הערות חדשות שנכתבו באפליקציה
      var currentValues = [];
      var lastRow = sheet.getLastRow();
      if (lastRow >= 2) {
        currentValues = sheet.getRange(2, 1, lastRow - 1, numCols).getValues();
      }
      var prevNotesById = {};
      currentValues.forEach(function(r) {
        if (r[0]) prevNotesById[String(r[0])] = String(r[IDX.lastNote - 1] || '').trim();
      });

      // כתיבת הנתונים המעודכנים לגליון ראשי
      sheet.getRange(2, 1, rows.length, numCols).setValues(rows);
      updatedClients = Math.max(updatedClients, rows.length);

      // בדיקה ותיעוד הערות חדשות שנשלחו מהאפליקציה ביומן הפעילות + רענון קומבו
      var now = new Date();
      var logSheet = ss.getSheetByName(CFG.LOG);
      rows.forEach(function(r, idx) {
        var id = String(r[0]);
        var incomingNote = String(r[IDX.lastNote - 1] || '').trim();
        var prevNote = prevNotesById[id] || '';
        
        if (incomingNote && incomingNote !== prevNote) {
          // מפרידים מקטעים אם נשלח שרשור
          var chunks = incomingNote.split('\\n---\\n');
          var topNote = chunks[0].trim();
          
          // מוציאים את גוף ההערה
          var body = topNote;
          var parts = topNote.split(/\\s*\\|\\s*/);
          var author = r[IDX.updatedBy - 1] || 'Control Center';
          if (parts.length >= 3) {
            author = parts[2].replace('👤', '').trim() || author;
            body = parts.slice(3).join(' | ').trim() || parts.slice(2).join(' | ').trim();
          } else if (parts.length === 2) {
            body = parts[1].trim();
          }

          if (logSheet) {
            logSheet.appendRow([now, author, "app@claimai.co.il", id, r[1] + (r[2] ? ' · ' + r[2] : ''), "שיחה", "", "", "", body]);
            newNotesRecorded++;
          }
          
          // מרעננים את הקומבו (Data Validation) של ההערות עבור שורה זו
          try {
            refreshNoteDropdown_(sheet, idx + 2, id);
          } catch(eDropdown) {}
        }
      });

      try { recompute_(sheet); } catch (re) {}
    }

    // 2. עדכון גליון "דוח לקוחות ללא תיקים"
    if (data.noCasesRows && data.noCasesRows.length > 0) {
      var noCasesSheet = ss.getSheetByName("דוח לקוחות ללא תיקים");
      if (!noCasesSheet) {
        noCasesSheet = ss.insertSheet("דוח לקוחות ללא תיקים");
      }
      var ncRows = data.noCasesRows;
      var ncCols = ncRows[0].length;
      noCasesSheet.getRange(1, 1, ncRows.length, ncCols).setValues(ncRows);
      updatedNoCases = ncRows.length;
    }

    // 3. עדכון גליון באגים ופיתוחים
    var prodSheetId = data.productSpreadsheetId || "DEMO_PRODUCT_SPREADSHEET_ID";
    try {
      var prodSs = SpreadsheetApp.openById(prodSheetId);
      if (data.bugs && data.bugs.length > 0) {
        var bugSheet = prodSs.getSheetByName("Fixes & Bugs");
        if (bugSheet) {
          bugSheet.getRange(3, 1, data.bugs.length, data.bugs[0].length).setValues(data.bugs);
          updatedBugs = data.bugs.length;
        }
      }
      if (data.roadmap && data.roadmap.length > 0) {
        var rmSheet = prodSs.getSheetByName("Product Roadmap");
        if (rmSheet) {
          rmSheet.getRange(3, 1, data.roadmap.length, data.roadmap[0].length).setValues(data.roadmap);
          updatedRoadmap = data.roadmap.length;
        }
      }
    } catch (pe) {
      console.warn("Product sheet write skipped in doPost:", pe);
    }

    // 4. תיעוד פעולת הסנכרון הכללית
    try {
      appendLog_([new Date(), "Control Center API", "api@claimai.co.il", "", "", "סנכרון דו-כיווני", "Web App Webhook", "", "", 
        "עודכנו " + updatedClients + " לקוחות, " + newNotesRecorded + " הערות חדשות נרשמו, " + updatedNoCases + " ללא תיקים, " + (updatedBugs + updatedRoadmap) + " משימות מוצר"]);
    } catch (le) {
      console.warn("Log write skipped:", le);
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "success",
      message: "סנכרון דו-כיווני כולל הערות הושלם בהצלחה!",
      timestamp: new Date().toISOString(),
      updatedClients: updatedClients,
      newNotesRecorded: newNotesRecorded,
      updatedNoCases: updatedNoCases,
      updatedBugs: updatedBugs,
      updatedRoadmap: updatedRoadmap
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
/* ===================================================================
 * דוח יומי לאייל — הערות של היום, סטטוסים שהשתנו, פגישות מהיומן
 * נשלח אוטומטית כל יום בשעה 17:00 (Asia/Jerusalem)
 *
 * התקנה חד-פעמית: הרצת installDailyReportTrigger() מהעורך (Run).
 * שליחה ידנית: sendDailyReportToEyal()
 * תצוגה מקדימה בלי שליחה: sendDailyReportToEyal(true)
 * ביטול התזכורת היומית: removeDailyReportTrigger()
 * =================================================================== */

var DAILY_REPORT_RECIPIENT = "exec@demo.example";
var DAILY_REPORT_SENDER = "admin@demo.example";
var DAILY_REPORT_TZ = "Asia/Jerusalem";
var DAILY_REPORT_NOTES_SS = "DEMO_NOTES_SPREADSHEET_ID";
var DAILY_REPORT_NOTES_GID = "0";
var DAILY_REPORT_CRM_SS = "DEMO_CRM_SPREADSHEET_ID";
var DAILY_REPORT_SNAPSHOT_KEY = "CLAIMAI_DAILY_STATUS_SNAPSHOT";
var DAILY_REPORT_TRIGGER_FN = "sendDailyReportToEyal";

function installDailyReportTrigger() {
  removeDailyReportTrigger();
  ScriptApp.newTrigger(DAILY_REPORT_TRIGGER_FN)
    .timeBased()
    .everyDays(1)
    .atHour(17)
    .nearMinute(0)
    .inTimezone(DAILY_REPORT_TZ)
    .create();
  Logger.log("Daily report trigger installed: every day at 17:00 " + DAILY_REPORT_TZ);
  return "installed";
}

function removeDailyReportTrigger() {
  var removed = 0;
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === DAILY_REPORT_TRIGGER_FN) {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  return removed;
}

function drPad_(num) {
  return ("0" + num).slice(-2);
}

function drDateKey_(date) {
  return drPad_(date.getDate()) + "." + drPad_(date.getMonth() + 1) + "." + date.getFullYear();
}

function drOneLine_(text) {
  return String(text === null || text === undefined ? "" : text)
    .split("\\r").join(" ")
    .split("\\n").join(" ")
    .split("\\t").join(" ")
    .replace(/ {2,}/g, " ")
    .trim();
}

function drEscape_(text) {
  return drOneLine_(text).split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;");
}

function drCellText_(value) {
  if (value === null || value === undefined || value === "") return "";
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, DAILY_REPORT_TZ, "dd.MM.yyyy HH:mm");
  }
  return drOneLine_(value);
}

function drParseDateKey_(text) {
  var normalized = String(text === null || text === undefined ? "" : text).split("/").join(".");
  var match = normalized.match(/([0-9]{1,2})[.]([0-9]{1,2})[.]([0-9]{2,4})/);
  if (!match) return null;
  var year = Number(match[3]);
  if (year < 100) year = year + 2000;
  return drPad_(Number(match[1])) + "." + drPad_(Number(match[2])) + "." + year;
}

/** מפרק שורת הערה מהגיליון: תאריך ושעה | לקוח | 👤 מחבר | טקסט */
function drSplitNote_(line) {
  var parts = String(line || "").split(" | ");
  var when = parts.length > 1 ? parts.shift() : "";
  var author = "";
  for (var i = 0; i < parts.length; i++) {
    if (parts[i].indexOf("👤") >= 0) {
      author = parts[i].split("👤").join("").trim();
      parts.splice(i, 1);
      break;
    }
  }
  var client = parts.length > 1 ? parts.shift() : "";
  return { when: when, client: client, author: author, text: parts.join(" | ") };
}

/** הערות שנכתבו היום בגיליון היסטוריית ההערות */
function drCollectNotesToday_(todayKey) {
  var notes = [];
  var ss = SpreadsheetApp.openById(DAILY_REPORT_NOTES_SS);
  var sheets = ss.getSheets();
  var sheet = null;
  for (var i = 0; i < sheets.length; i++) {
    if (String(sheets[i].getSheetId()) === String(DAILY_REPORT_NOTES_GID)) {
      sheet = sheets[i];
      break;
    }
  }
  if (!sheet) sheet = sheets[0];
  if (!sheet) return notes;

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return notes;

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  for (var r = 0; r < values.length; r++) {
    var parts = [];
    for (var c = 0; c < values[r].length; c++) {
      var cell = drCellText_(values[r][c]);
      if (cell) parts.push(cell);
    }
    if (!parts.length) continue;
    var line = parts.join(" | ");
    if (drParseDateKey_(line) !== todayKey) continue;
    notes.push(line);
  }
  return notes;
}

/** סטטוסים שהשתנו היום — השוואה לצילום המצב של הריצה הקודמת */
function drCollectStatusChanges_(todayKey) {
  var changes = [];
  var props = PropertiesService.getScriptProperties();
  var previous = { statuses: null };
  var rawPrevious = props.getProperty(DAILY_REPORT_SNAPSHOT_KEY);
  if (rawPrevious) {
    try {
      var parsed = JSON.parse(rawPrevious);
      if (parsed && parsed.statuses) previous = parsed;
    } catch (e) {
      previous = { statuses: null };
    }
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) ss = SpreadsheetApp.openById(DAILY_REPORT_CRM_SS);
  var sheet = ss.getSheetByName("ראשי") || ss.getActiveSheet();
  if (!sheet) return changes;

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return changes;

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = [];
  for (var h = 0; h < values[0].length; h++) headers.push(drOneLine_(values[0][h]));

  var idCol = headers.indexOf("ID");
  var nameCol = headers.indexOf("שם איש קשר");
  var statusCol = headers.indexOf("סטטוס");
  if (statusCol < 0) {
    for (var s = 0; s < headers.length; s++) {
      if (headers[s].indexOf("סטטוס") === 0) {
        statusCol = s;
        break;
      }
    }
  }
  if (idCol < 0) idCol = 0;
  if (nameCol < 0) nameCol = 1;
  if (statusCol < 0) return changes;

  var snapshot = { date: todayKey, statuses: {} };
  for (var r = 1; r < values.length; r++) {
    var id = drOneLine_(values[r][idCol]);
    if (!id) continue;
    var name = drOneLine_(values[r][nameCol]);
    var status = drOneLine_(values[r][statusCol]);
    snapshot.statuses[id] = status;
    if (!previous.statuses) continue;
    var before = previous.statuses[id];
    if (before === undefined || before === null) continue;
    if (before === status) continue;
    changes.push({ id: id, name: name, from: before, to: status });
  }

  props.setProperty(DAILY_REPORT_SNAPSHOT_KEY, JSON.stringify(snapshot));
  return changes;
}

/** פגישות היום מיומן Google */
function drCollectMeetings_() {
  var meetings = [];
  var events = CalendarApp.getEventsForDay(new Date());
  for (var i = 0; i < events.length; i++) {
    var event = events[i];
    var attendees = [];
    try {
      var guests = event.getGuestList();
      for (var g = 0; g < guests.length; g++) attendees.push(guests[g].getEmail());
    } catch (guestErr) {
      attendees = [];
    }
    meetings.push({
      title: drOneLine_(event.getTitle()) || "(ללא כותרת)",
      start: Utilities.formatDate(event.getStartTime(), DAILY_REPORT_TZ, "HH:mm"),
      end: Utilities.formatDate(event.getEndTime(), DAILY_REPORT_TZ, "HH:mm"),
      allDay: event.isAllDayEvent(),
      location: drOneLine_(event.getLocation()),
      description: drOneLine_(event.getDescription()),
      attendees: attendees
    });
  }
  meetings.sort(function (a, b) {
    if (a.start === b.start) return 0;
    return a.start < b.start ? -1 : 1;
  });
  return meetings;
}

function drSection_(title, accent, bodyHtml, emptyText) {
  var html = '<div style="margin-bottom:18px;">';
  html += '<div style="font-size:13px;font-weight:bold;color:#0f172a;border-right:4px solid ' + accent + ';padding-right:8px;margin-bottom:8px;">' + title + '</div>';
  html += bodyHtml ? bodyHtml : '<div style="font-size:12px;color:#64748b;">' + emptyText + '</div>';
  html += '</div>';
  return html;
}

/**
 * בונה את תוכן הדוח. dryRun מחזיר את התוכן בלי לשלוח מייל.
 */
function sendDailyReportToEyal(dryRun) {
  var now = new Date();
  var todayKey = drDateKey_(now);
  var dayLabel = Utilities.formatDate(now, DAILY_REPORT_TZ, "dd.MM.yyyy");

  var notes = [];
  var changes = [];
  var meetings = [];
  var errors = [];

  try {
    notes = drCollectNotesToday_(todayKey);
  } catch (notesErr) {
    errors.push("הערות: " + notesErr);
  }
  try {
    changes = drCollectStatusChanges_(todayKey);
  } catch (changesErr) {
    errors.push("סטטוסים: " + changesErr);
  }
  try {
    meetings = drCollectMeetings_();
  } catch (meetingsErr) {
    errors.push("יומן: " + meetingsErr);
  }

  var subject = "דוח יומי · ClaimAI · " + dayLabel + " — " +
    notes.length + " הערות · " + changes.length + " שינויי סטטוס · " + meetings.length + " פגישות";

  var textLines = [];
  textLines.push("דוח יומי · ClaimAI Control Center · " + dayLabel);
  textLines.push("");
  textLines.push("📝 הערות שנכתבו היום (" + notes.length + "):");
  if (notes.length === 0) {
    textLines.push("- אין הערות חדשות היום");
  } else {
    for (var n = 0; n < notes.length; n++) {
      var parsedNote = drSplitNote_(notes[n]);
      textLines.push("- " + (parsedNote.client ? parsedNote.client + ": " : "") + parsedNote.text +
        (parsedNote.author ? " (" + parsedNote.author + ")" : ""));
    }
  }
  textLines.push("");
  textLines.push("🔁 סטטוסים ששונו היום (" + changes.length + "):");
  if (changes.length === 0) {
    textLines.push("- לא שונו סטטוסים היום");
  } else {
    for (var c = 0; c < changes.length; c++) {
      textLines.push("- " + changes[c].id + " · " + changes[c].name + ": " +
        (changes[c].from || "(ריק)") + " → " + (changes[c].to || "(ריק)"));
    }
  }
  textLines.push("");
  textLines.push("📅 פגישות היום מהיומן (" + meetings.length + "):");
  if (meetings.length === 0) {
    textLines.push("- אין פגישות ביומן היום");
  } else {
    for (var m = 0; m < meetings.length; m++) {
      var meeting = meetings[m];
      var meetingLine = "- " + (meeting.allDay ? "כל היום" : meeting.start + "-" + meeting.end) + " · " + meeting.title;
      if (meeting.location) meetingLine += " · " + meeting.location;
      if (meeting.description) meetingLine += " · " + meeting.description;
      textLines.push(meetingLine);
    }
  }
  if (errors.length > 0) {
    textLines.push("");
    textLines.push("⚠️ חלקים שלא נאספו: " + errors.join(" ; "));
  }
  textLines.push("");
  textLines.push("נשלח אוטומטית בשעה 17:00 · ClaimAI Control Center");

  var notesHtml = "";
  for (var hn = 0; hn < notes.length; hn++) {
    var noteHtml = drSplitNote_(notes[hn]);
    notesHtml += '<div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-bottom:6px;">';
    notesHtml += '<div style="font-size:12px;font-weight:bold;color:#0f172a;">' + drEscape_(noteHtml.client || "לקוח לא מזוהה") + '</div>';
    notesHtml += '<div style="font-size:13px;color:#334155;line-height:1.6;margin-top:4px;">' + drEscape_(noteHtml.text) + '</div>';
    notesHtml += '<div style="font-size:10px;color:#94a3b8;margin-top:6px;">' + drEscape_(noteHtml.when) +
      (noteHtml.author ? " · 👤 " + drEscape_(noteHtml.author) : "") + '</div>';
    notesHtml += '</div>';
  }

  var changesHtml = "";
  if (changes.length > 0) {
    changesHtml = '<table style="width:100%;border-collapse:collapse;font-size:12px;">';
    for (var hc = 0; hc < changes.length; hc++) {
      changesHtml += '<tr>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-weight:bold;">' + drEscape_(changes[hc].name) + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;color:#64748b;font-family:monospace;">' + drEscape_(changes[hc].id) + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;color:#b91c1c;">' + drEscape_(changes[hc].from || "(ריק)") + '</td>' +
        '<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;color:#15803d;font-weight:bold;">' + drEscape_(changes[hc].to || "(ריק)") + '</td>' +
        '</tr>';
    }
    changesHtml += '</table>';
  }

  var meetingsHtml = "";
  for (var hm = 0; hm < meetings.length; hm++) {
    var item = meetings[hm];
    meetingsHtml += '<div style="border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;margin-bottom:6px;">';
    meetingsHtml += '<div style="font-size:12px;font-weight:bold;color:#0f172a;">' +
      (item.allDay ? "כל היום" : drEscape_(item.start + "-" + item.end)) + " · " + drEscape_(item.title) + '</div>';
    if (item.location) {
      meetingsHtml += '<div style="font-size:11px;color:#475569;margin-top:3px;">📍 ' + drEscape_(item.location) + '</div>';
    }
    if (item.description) {
      meetingsHtml += '<div style="font-size:11px;color:#475569;margin-top:3px;line-height:1.5;">' + drEscape_(item.description) + '</div>';
    }
    if (item.attendees.length > 0) {
      meetingsHtml += '<div style="font-size:10px;color:#94a3b8;margin-top:4px;">👥 ' + drEscape_(item.attendees.join(", ")) + '</div>';
    }
    meetingsHtml += '</div>';
  }

  var html = "";
  html += '<div dir="rtl" style="font-family:Arial,Helvetica,sans-serif;background:#f1f5f9;padding:20px;">';
  html += '<div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">';
  html += '<div style="background:#0f172a;color:#ffffff;padding:18px 20px;">';
  html += '<div style="font-size:11px;color:#93c5fd;font-weight:bold;">ClaimAI Control Center · דוח יומי</div>';
  html += '<div style="font-size:20px;font-weight:bold;margin-top:4px;">' + dayLabel + '</div>';
  html += '<div style="font-size:12px;color:#cbd5e1;margin-top:6px;">' + notes.length + ' הערות · ' +
    changes.length + ' שינויי סטטוס · ' + meetings.length + ' פגישות</div>';
  html += '</div>';
  html += '<div style="padding:18px 20px;">';
  html += drSection_("📝 הערות שנכתבו היום (" + notes.length + ")", "#2563eb", notesHtml, "אין הערות חדשות היום.");
  html += drSection_("🔁 סטטוסים ששונו היום (" + changes.length + ")", "#7c3aed", changesHtml, "לא שונו סטטוסים היום.");
  html += drSection_("📅 פגישות היום מהיומן (" + meetings.length + ")", "#0891b2", meetingsHtml, "אין פגישות ביומן היום.");
  if (errors.length > 0) {
    html += '<div style="font-size:11px;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:10px;margin-bottom:12px;">' +
      drEscape_("⚠️ חלקים שלא נאספו: " + errors.join(" ; ")) + '</div>';
  }
  html += '<div style="font-size:10px;color:#94a3b8;border-top:1px solid #e2e8f0;padding-top:10px;">נשלח אוטומטית בשעה 17:00 · ClaimAI Control Center</div>';
  html += '</div></div></div>';

  var result = {
    status: "success",
    action: "daily_report",
    date: dayLabel,
    subject: subject,
    text: textLines.join("\\n"),
    html: html,
    counts: { notes: notes.length, statusChanges: changes.length, meetings: meetings.length },
    errors: errors,
    emailSent: false
  };

  if (dryRun) return result;

  var usedFrom = DAILY_REPORT_SENDER;
  try {
    GmailApp.sendEmail(DAILY_REPORT_RECIPIENT, subject, result.text, {
      htmlBody: html,
      from: DAILY_REPORT_SENDER,
      replyTo: DAILY_REPORT_SENDER,
      name: "ClaimAI · דוח יומי"
    });
  } catch (aliasErr) {
    usedFrom = Session.getEffectiveUser().getEmail();
    GmailApp.sendEmail(DAILY_REPORT_RECIPIENT, subject, result.text, {
      htmlBody: html,
      replyTo: DAILY_REPORT_SENDER,
      name: "ClaimAI · דוח יומי"
    });
  }

  result.emailSent = true;
  result.sentTo = DAILY_REPORT_RECIPIENT;
  result.sentFrom = usedFrom;
  result.message = "הדוח היומי נשלח ל-" + DAILY_REPORT_RECIPIENT + " מ-" + usedFrom;
  return result;
}
`;
