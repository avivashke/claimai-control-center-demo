import { getSheetsWebhookUrl } from './googleSheetsBackupService';

export interface DailyReportResult {
  success: boolean;
  message: string;
}

const TIMEOUT_MS = 30_000;

/**
 * מפעיל את הדוח היומי לאייל דרך ה-Web App (action=daily_report).
 * הסקריפט אוסף את הנתונים בעצמו — הערות של היום, סטטוסים שהשתנו ופגישות
 * מהיומן — ושולח את המייל. השליחה האוטומטית עצמה רצה ב-trigger בשעה 17:00.
 */
export const sendDailyReportNow = async (): Promise<DailyReportResult> => {
  const webhookUrl = getSheetsWebhookUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const separator = webhookUrl.includes('?') ? '&' : '?';
    const url = `${webhookUrl}${separator}action=daily_report&t=${Date.now()}`;
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    const data: any = await response.json().catch(() => null);

    if (data?.action === 'daily_report' && data.status === 'success') {
      if (data.emailSent) {
        return { success: true, message: String(data.message || 'הדוח היומי נשלח לאייל.') };
      }
      return { success: false, message: 'הסקריפט בנה את הדוח אך לא אישר שהמייל נשלח.' };
    }
    if (data?.status === 'error') {
      return { success: false, message: `הסקריפט החזיר שגיאה: ${data.error || ''}` };
    }
    return {
      success: false,
      message: 'הגרסה הפרוסה של הסקריפט לא כוללת את הדוח היומי — צריך להדביק את הסקריפט המעודכן, להריץ installDailyReportTrigger() ולפרסם Version חדש.'
    };
  } catch (err: any) {
    return {
      success: false,
      message: err?.name === 'AbortError'
        ? 'הסקריפט לא הגיב תוך 30 שניות'
        : `שגיאה בהפעלת הדוח: ${err?.message || err}`
    };
  } finally {
    clearTimeout(timer);
  }
};
