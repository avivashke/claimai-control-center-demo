import { getSheetsWebhookUrl } from './googleSheetsBackupService';

/**
 * "בוט" ה-Google Apps Script (Web App) שרץ בהרשאות של חשבון ה-Gmail של אביב.
 * הוא מבצע את הפעולות מול יומן Google ו-Gmail בלי שום OAuth Client ID בדפדפן
 * ובלי פרויקט Google Cloud או חיוב.
 */

const BRIDGE_TIMEOUT_MS = 45_000;

export interface GoogleBridgeEvent {
  id: string;
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  allDay: boolean;
  htmlLink?: string;
  meetLink?: string;
  attendees?: string[];
  organizer?: string;
}

export const isGoogleBridgeConfigured = (): boolean => !!getSheetsWebhookUrl();

const parseJson = (text: string): any => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/**
 * כשה-Web App קורס בזמן טעינה (למשל SyntaxError בגלל הצהרה כפולה) גוגל מחזירה
 * דף HTML של שגיאה במקום JSON — שולפים ממנו את ההודעה כדי שהמשתמש יראה אותה.
 */
const extractHtmlError = (text: string): string | null => {
  if (!/<html/i.test(text)) return null;
  const stripped = text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped ? stripped.slice(0, 400) : null;
};

/**
 * Posts a command to the Apps Script web app. text/plain keeps the request a
 * "simple" CORS request, so Google does not need a preflight response.
 */
export const callGoogleBridge = async (payload: Record<string, any>): Promise<any> => {
  const url = getSheetsWebhookUrl();
  if (!url) throw new Error('לא הוגדר Google Apps Script (Webhook) — הזן את הכתובת בהגדרות');

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), BRIDGE_TIMEOUT_MS) : null;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      ...(controller ? { signal: controller.signal } : {})
    });

    const raw = await res.text();
    const data = parseJson(raw);
    if (!data) {
      const htmlError = extractHtmlError(raw);
      if (htmlError) throw new Error(`הסקריפט נכשל בגוגל: ${htmlError}`);
      throw new Error(`הסקריפט החזיר תשובה לא תקינה (${res.status})`);
    }
    if (data.status === 'error') throw new Error(data.error || 'הסקריפט החזיר שגיאה');
    return data;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('הסקריפט לא הגיב בזמן — נסה שוב');
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const OUTDATED_SCRIPT = 'גרסת הסקריפט המותקנת בגוגל אינה כוללת את פעולות היומן (calendar_list / calendar_create). פתח הגדרות → מסד נתונים → העתק את הקוד, החלף בו את תוכן הקובץ webhook.gs (לא Code.gs) ופרסם New version.';

export const listEventsViaBridge = async (timeMin: Date, timeMax: Date): Promise<GoogleBridgeEvent[]> => {
  const data = await callGoogleBridge({
    action: 'calendar_list',
    start: timeMin.toISOString(),
    end: timeMax.toISOString()
  });
  if (!Array.isArray(data?.events)) throw new Error(OUTDATED_SCRIPT);
  return data.events as GoogleBridgeEvent[];
};

export interface BridgeEventInput {
  title: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  attendees?: string[];
  allDay?: boolean;
}

export const createEventViaBridge = async (input: BridgeEventInput): Promise<GoogleBridgeEvent> => {
  const data = await callGoogleBridge({
    action: 'calendar_create',
    title: input.title,
    description: input.description || '',
    location: input.location || '',
    start: input.start,
    end: input.end,
    allDay: !!input.allDay,
    attendees: (input.attendees || []).map(e => e.trim()).filter(Boolean),
    sendInvites: true
  });
  if (!data?.event) throw new Error(OUTDATED_SCRIPT);
  return data.event as GoogleBridgeEvent;
};
