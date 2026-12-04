import { Client } from '../types';
import { getStoredPasswords, generateAdminResetCode } from './authService';
import { getGoogleAccessToken, getGoogleClientId, setGoogleClientId } from './googleOAuthService';
import { getSheetsWebhookUrl } from './googleSheetsBackupService';

export const EYAL_PRIMARY_EMAIL = 'exec@demo.example';
export const PRODUCTION_WEB_URL = 'https://claimai-demo.avivashke95.workers.dev';

// כל המיילים לאייל נשלחים מהכתובת האישית של אביב, לא מכתובת המערכת
export const SENDER_EMAIL = 'admin@demo.example';

export interface EyalClientNoteEmailPackage {
  to: string;
  senderEmail: string;
  subject: string;
  body: string;
  htmlBody: string;
  mailtoUrl: string;
  gmailComposeUrl: string;
  clientCardUrl: string;
  hasCustomPassword: boolean;
  resetCode: string | null;
}

/**
 * Opens Gmail's compose window signed in as the sender address
 * (authuser) so the message is actually sent from admin@demo.example.
 */
export const buildGmailComposeUrl = (
  to: string,
  subject: string,
  body: string,
  from: string = SENDER_EMAIL
): string => {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    tf: '1',
    to,
    su: subject,
    body,
    authuser: from
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
};

/**
 * Builds the complete email package for sending a client note to Eyal,
 * including client context, past notes history, direct link to client card,
 * and an automatic 6-digit password reset code if Eyal hasn't set a personal password yet.
 */
export const buildEyalClientNoteEmail = (
  client: Client,
  noteText: string,
  authorName: string = 'אביב אשכנזי'
): EyalClientNoteEmailPackage => {
  const cleanEyalEmail = EYAL_PRIMARY_EMAIL.toLowerCase();
  const storedPasswords = getStoredPasswords();
  
  // Check if Eyal has defined a custom personal password
  const hasCustomPassword = Boolean(
    storedPasswords[cleanEyalEmail] || 
    storedPasswords['exec@demo.example'] ||
    storedPasswords['user-eyal']
  );

  let resetCode: string | null = null;
  if (!hasCustomPassword) {
    const codeRes = generateAdminResetCode(cleanEyalEmail);
    if (codeRes.success) {
      resetCode = codeRes.code;
    }
  }

  // Generate web app link to this specific client
  const baseUrl = typeof window !== 'undefined' && window.location.origin 
    ? window.location.origin 
    : PRODUCTION_WEB_URL;
  const clientCardUrl = `${baseUrl}/?client=${encodeURIComponent(client.id)}`;

  const companyDisplay = client.company ? ` (${client.company})` : '';
  const subject = `[ClaimAI CRM] הערה דחופה לגבי לקוח: ${client.name}${companyDisplay}`;

  const timestamp = new Date().toLocaleDateString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  // Extract previous notes
  const allNotes = client.lastNote ? client.lastNote.split('\n---\n') : [];
  const previousNotes = allNotes.filter(n => n.trim() !== noteText.trim());

  // Plain Text Body for mailto: and standard email clients
  let body = `היי אייל,

אביב אשכנזי (${SENDER_EMAIL}) שיתף איתך הערה חשובה ישירות מכרטיס הלקוח במערכת ClaimAI Control Center:

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📌 ההערה שנשלחה:
${noteText}
(נכתב על ידי: ${authorName} · בתאריך: ${timestamp})
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📊 פרטי הלקוח וקונטקסט מלא:
• שם לקוח: ${client.name} (מזהה: ${client.id})
• חברה / סוכנות: ${client.company || '—'}
• סוג עסק: ${client.businessType || '—'}
• סטטוס נוכחי: ${client.status || '—'} ${client.subStatus ? `(${client.subStatus})` : ''}
• עדיפות: ${client.priority || '—'} | טמפרטורה: ${client.temperature || '—'}
• דורש טיפול: ${client.requiresAttention ? 'כן (דחוף) 🚨' : 'לא'}
• טלפון: ${client.phone || '—'}
• אימייל: ${client.email || '—'}
• סוכן / אחראי: ${client.assignedTo || '—'}
• מיקום: ${client.location || '—'}
• מקור הגעה: ${client.source || '—'}
• נפח תביעות חודשי: ${client.monthlyClaims || '—'}
• מועד מעקב / פגישה הבאה: ${client.nextFollowUpDate || '—'}

🔗 קישור ישיר לפתיחת כרטיס הלקוח במערכת:
${clientCardUrl}
`;

  if (previousNotes.length > 0) {
    body += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n📜 היסטוריית הערות קודמות של הלקוח:\n`;
    previousNotes.forEach((n, idx) => {
      body += `\n[${idx + 1}] ${n.trim()}\n`;
    });
  }

  if (client.generalNotes) {
    body += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n📝 מידע נוסף והערות כלליות:\n${client.generalNotes}\n`;
  }

  if (resetCode) {
    body += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n🔑 התחברות ראשונית למערכת עבור אייל:
טרם הוגדרה עבורך סיסמה אישית. קוד האיפוס הראשוני החד-פעמי שלך לכניסה למערכת הוא:
👉 ${resetCode} 👈
(קוד זה תקף ל-24 שעות. בכניסה הראשונה תוכל להזין קוד זה ולקבוע לעצמך סיסמה אישית קבועה).
`;
  }

  body += `\n---\nבברכה,\nאביב אשכנזי\n${SENDER_EMAIL}\nClaimAI Control Center · ${baseUrl}`;

  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  // Rich HTML Body for Webhook / API Sending (HTML-escaped to prevent injection)
  const htmlBody = `
    <div dir="rtl" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; color: #f8fafc; padding: 24px; border-radius: 12px; max-width: 650px; margin: auto; border: 1px solid #1e293b;">
      <div style="border-bottom: 2px solid #3b82f6; padding-bottom: 12px; margin-bottom: 20px;">
        <span style="background-color: #1e3a8a; color: #93c5fd; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: bold;">ClaimAI CRM · שיתוף הערה</span>
        <h2 style="color: #ffffff; margin: 10px 0 4px 0; font-size: 20px;">הערה חשובה לגבי ${esc(client.name)}</h2>
        <span style="color: #94a3b8; font-size: 12px;">מאת: ${esc(authorName)} · ${esc(timestamp)}</span>
      </div>

      <div style="background-color: #1e293b; border-right: 4px solid #3b82f6; padding: 16px; border-radius: 8px; margin-bottom: 20px;">
        <div style="font-size: 11px; color: #94a3b8; font-weight: bold; margin-bottom: 6px;">תוכן ההערה:</div>
        <div style="font-size: 14px; color: #f1f5f9; line-height: 1.6; white-space: pre-wrap;">${esc(noteText)}</div>
      </div>

      ${resetCode ? `
        <div style="background: linear-gradient(135deg, #1e1b4b, #312e81); border: 1px solid #6366f1; border-radius: 10px; padding: 16px; margin-bottom: 20px; text-align: center;">
          <div style="color: #c7d2fe; font-size: 12px; font-weight: bold; margin-bottom: 4px;">🔑 קוד איפוס סיסמה ראשוני למערכת עבור אייל:</div>
          <div style="font-size: 28px; font-family: monospace; font-weight: 800; color: #38bdf8; letter-spacing: 4px; margin: 8px 0;">${esc(resetCode)}</div>
          <div style="color: #94a3b8; font-size: 11px;">קוד זה תקף ל-24 שעות. השתמש בו בכניסה למערכת לקביעת סיסמה אישית קבועה.</div>
        </div>
      ` : ''}

      <div style="background-color: #090d16; border: 1px solid #1e293b; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
        <h3 style="color: #60a5fa; font-size: 13px; margin: 0 0 10px 0; border-bottom: 1px solid #1e293b; padding-bottom: 6px;">📋 פרטי לקוח וקונטקסט מלא</h3>
        <table style="width: 100%; font-size: 12px; color: #cbd5e1; border-collapse: collapse;">
          <tr><td style="padding: 4px 0; color: #64748b; width: 35%;">שם ומזהה:</td><td style="font-weight: bold; color: #fff;">${esc(client.name)} (${esc(client.id)})</td></tr>
          <tr><td style="padding: 4px 0; color: #64748b;">חברה / סוכנות:</td><td>${esc(client.company || '—')}</td></tr>
          <tr><td style="padding: 4px 0; color: #64748b;">סטטוס:</td><td><span style="background-color: #334155; padding: 2px 6px; border-radius: 4px;">${esc(client.status)}</span></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b;">טלפון:</td><td><a href="tel:${esc(client.phone || '')}" style="color: #38bdf8; text-decoration: none;">${esc(client.phone || '—')}</a></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b;">אימייל:</td><td><a href="mailto:${esc(client.email || '')}" style="color: #38bdf8; text-decoration: none;">${esc(client.email || '—')}</a></td></tr>
          <tr><td style="padding: 4px 0; color: #64748b;">דורש טיפול:</td><td style="color: ${client.requiresAttention ? '#ef4444' : '#10b981'}; font-weight: bold;">${client.requiresAttention ? 'כן (דחוף) 🚨' : 'לא'}</td></tr>
        </table>
      </div>

      <div style="text-align: center; margin: 24px 0;">
        <a href="${esc(clientCardUrl)}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 13px; display: inline-block; box-shadow: 0 4px 12px rgba(37,99,235,0.4);">
          📂 פתח כרטיס לקוח במערכת ClaimAI
        </a>
      </div>

      ${previousNotes.length > 0 ? `
        <div style="margin-top: 20px; border-top: 1px solid #1e293b; padding-top: 14px;">
          <h4 style="color: #94a3b8; font-size: 12px; margin: 0 0 8px 0;">📜 היסטוריית הערות קודמות:</h4>
          <div style="font-size: 11px; color: #94a3b8; line-height: 1.5;">
            ${previousNotes.slice(0, 5).map(n => `<div style="background-color: #1e293b; padding: 8px; border-radius: 6px; margin-bottom: 6px;">${esc(n)}</div>`).join('')}
          </div>
        </div>
      ` : ''}

      <div style="border-top: 1px solid #1e293b; margin-top: 20px; padding-top: 12px; font-size: 11px; color: #475569; text-align: center;">
        נשלח על ידי ${esc(authorName)} · ${esc(SENDER_EMAIL)} · ClaimAI Control Center · ${esc(baseUrl)}
      </div>
    </div>
  `;

  // mailto URL with safe encoding (kept for legacy clients only)
  const mailtoUrl = `mailto:${EYAL_PRIMARY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  // Gmail compose as the personal sender address
  const gmailComposeUrl = buildGmailComposeUrl(EYAL_PRIMARY_EMAIL, subject, body, SENDER_EMAIL);

  return {
    to: EYAL_PRIMARY_EMAIL,
    senderEmail: SENDER_EMAIL,
    subject,
    body,
    htmlBody,
    mailtoUrl,
    gmailComposeUrl,
    clientCardUrl,
    hasCustomPassword,
    resetCode
  };
};

// בקשה תקועה לא משאירה את כפתור השליחה במצב "שולח" לנצח
const SEND_TIMEOUT_MS = 25_000;

/**
 * מתרגם שגיאה גולמית מהסקריפט להודעה שאפשר לפעול לפיה.
 * חשוב במיוחד לשגיאת ההרשאות: עד לתיקון ה-manifest כל ניסיון שליחה נכשל,
 * ואם לא נציג את הסיבה המדויקת אי אפשר להבין שהסקריפט הוא הבעיה.
 */
/**
 * הסדר שחייב להיעשות בדיוק כך. הוספת ה-scope ל-manifest לבדה אינה מספיקה:
 * ההרשאה נוצרת רק כשמריצים פונקציה שנוגעת ב-Gmail בתוך העורך ומאשרים את הבקשה.
 */
export const GMAIL_PERMISSION_STEPS = [
  '1. בפרויקט ה-Apps Script: Project Settings → סמן "Show \'appsscript.json\' manifest file in editor".',
  '2. ב-appsscript.json הוסף ל-oauthScopes את "https://mail.google.com/" ושמור.',
  '3. בתפריט בחירת הפונקציות בחר authorizeGmail ולחץ Run — ואשר את בקשת ההרשאה. זה השלב שיוצר את ההרשאה בפועל.',
  '4. Deploy → Manage deployments → ✏️ → Version: New version → Deploy — באותו Deployment, כדי שכתובת ה-Web App לא תשתנה.',
  '5. אם לא הופיעה בקשת הרשאה: בטל את הגישה ב-https://myaccount.google.com/permissions ואז חזור לשלב 3.'
].join('\n');

const explainSendError = (rawReason: string): string => {
  const text = String(rawReason || '').trim();
  if (/permissions are not sufficient|Required permissions|gmail\.com\/|gmail\.send|gmail\.compose|insufficient/i.test(text)) {
    return `${text}\nהסקריפט פועל אך חסרה לו הרשאת Gmail. הסדר המדויק לתיקון:\n${GMAIL_PERMISSION_STEPS}`;
  }
  if (/Failed to fetch|NetworkError|Load failed|Network request failed/i.test(text)) {
    return `${text}\nלא הצלחנו להגיע לסקריפט. ודא שהכתובת בהגדרות היא של ה-Web App הפעיל (Version חדש של אותו Deployment — לא Deployment חדש).`;
  }
  return text;
};

/**
 * Dispatches the email to Eyal from Aviv's own Gmail account (admin@demo.example):
 * the Apps Script Gmail sender sends it with this `from` address, and if the
 * automation can't confirm the send, Gmail compose opens signed in as Aviv.
 */
export { getGoogleClientId, setGoogleClientId };
export const isGmailApiConfigured = (): boolean => !!getGoogleClientId();

export interface GmailPermissionStatus {
  authorized: boolean;
  deploymentOutdated: boolean;
  message: string;
}

/**
 * בודק אם לגרסה הפרוסה של הסקריפט יש הרשאת Gmail (action=auth_check).
 * זו קריאת GET בלבד — לא נשלח מייל ולא נכתב דבר בגיליון.
 */
export const checkGmailPermission = async (): Promise<GmailPermissionStatus> => {
  const webhookUrl = getSheetsWebhookUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const url = `${webhookUrl}${webhookUrl.includes('?') ? '&' : '?'}action=auth_check&t=${Date.now()}`;
    const response = await fetch(url, { signal: controller.signal });
    const rawText = await response.text().catch(() => '');
    let data: any = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }

    if (data && data.action === 'auth_check') {
      if (data.gmailAuthorized === true) {
        const aliases: string[] = Array.isArray(data.aliases) ? data.aliases : [];
        return {
          authorized: true,
          deploymentOutdated: false,
          message: `לסקריפט הפרוס יש הרשאת Gmail${aliases.length ? ` (aliases: ${aliases.join(', ')})` : ''}. אם השליחה עדיין נכשלת, נסה שוב — ייתכן שהרשאה נוצרה אחרי הגרסה הפרוסה.`
        };
      }
      return {
        authorized: false,
        deploymentOutdated: false,
        message: `לגרסה הפרוסה של הסקריפט אין הרשאת Gmail:\n${data.error || 'שגיאת הרשאות'}\n\nהסדר המדויק לתיקון:\n${GMAIL_PERMISSION_STEPS}`
      };
    }

    return {
      authorized: false,
      deploymentOutdated: true,
      message: `התשובה מהסקריפט אינה כוללת בדיקת הרשאות — כלומר ה-Deployment עדיין מריץ גרסה ישנה של הקוד.\n\nהסדר המדויק לתיקון:\n${GMAIL_PERMISSION_STEPS}`
    };
  } catch (e: any) {
    return {
      authorized: false,
      deploymentOutdated: false,
      message: e?.name === 'AbortError'
        ? 'הסקריפט לא הגיב תוך 25 שניות'
        : `לא הצלחנו לבדוק את הסקריפט: ${e?.message || e}`
    };
  } finally {
    clearTimeout(timer);
  }
};

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

const utf8ToBase64Url = (str: string): string =>
  btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** נושא בעברית חייב קידוד MIME, אחרת ה-API מציג ג'יבריש */
const encodeHeaderValue = (value: string): string =>
  /^[\x20-\x7E]*$/.test(value)
    ? value
    : `=?UTF-8?B?${btoa(unescape(encodeURIComponent(value)))}?=`;

const buildRfc2822 = (pkg: EyalClientNoteEmailPackage): string => {
  const boundary = 'claimai_' + Math.random().toString(36).slice(2);
  const from = pkg.senderEmail || SENDER_EMAIL;
  const lines: string[] = [];
  lines.push(`From: ${from}`);
  lines.push(`To: ${pkg.to}`);
  lines.push(`Subject: ${encodeHeaderValue(pkg.subject)}`);
  lines.push('MIME-Version: 1.0');
  lines.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  lines.push('');
  lines.push(`--${boundary}`);
  lines.push('Content-Type: text/plain; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: base64');
  lines.push('');
  lines.push(btoa(unescape(encodeURIComponent(pkg.body))));
  lines.push(`--${boundary}`);
  lines.push('Content-Type: text/html; charset="UTF-8"');
  lines.push('Content-Transfer-Encoding: base64');
  lines.push('');
  lines.push(btoa(unescape(encodeURIComponent(pkg.htmlBody))));
  lines.push(`--${boundary}--`);
  return lines.join('\r\n');
};

export const sendViaGmailApi = async (
  pkg: EyalClientNoteEmailPackage
): Promise<{ success: boolean; method: 'gmail-api'; message: string }> => {
  if (!isGmailApiConfigured()) {
    return { success: false, method: 'gmail-api', message: 'לא הוגדר Google OAuth Client ID' };
  }
  try {
    const token = await getGoogleAccessToken(GMAIL_SCOPE);
    const raw = utf8ToBase64Url(buildRfc2822(pkg));
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw })
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.id) {
      return { success: true, method: 'gmail-api', message: `המייל נשלח לאייל (${pkg.to}) ישירות מחשבון ה-Gmail שלך (Gmail API).` };
    }
    return { success: false, method: 'gmail-api', message: `Gmail API החזיר שגיאה: ${data?.error?.message || res.status}` };
  } catch (e: any) {
    return { success: false, method: 'gmail-api', message: `שגיאה בשליחה דרך Gmail API: ${e?.message || e}` };
  }
};

export const dispatchNoteEmailToEyal = async (
  pkg: EyalClientNoteEmailPackage
): Promise<{ success: boolean; method: 'webhook' | 'mailto' | 'gmail-api' | 'gmail-compose'; message: string }> => {
  // 1) Gmail API (permission-based, if configured)
  if (isGmailApiConfigured()) {
    const r = await sendViaGmailApi(pkg);
    if (r.success) return r;
    console.warn('Gmail API send failed, falling back:', r.message);
  }

  // 2) ה-Web App של Apps Script — תמיד מנסים, גם אם ניסיון קודם נכשל:
  //    אחרי שמתקנים הרשאות או מפרסמים גרסה חדשה, השליחה צריכה פשוט להתחיל לעבוד
  //    בלי שהדפדפן ימשיך לזכור את הכישלון הישן.
  const webhookUrl = getSheetsWebhookUrl();
  let failureReason = webhookUrl ? '' : 'לא הוגדרה כתובת Web App של הסקריפט בהגדרות';

  if (webhookUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8'
        },
        signal: controller.signal,
        body: JSON.stringify({
          action: 'send_email',
          from: pkg.senderEmail || SENDER_EMAIL,
          replyTo: pkg.senderEmail || SENDER_EMAIL,
          to: pkg.to,
          subject: pkg.subject,
          body: pkg.body,
          htmlBody: pkg.htmlBody
        })
      });

      const rawText = await response.text().catch(() => '');
      let data: any = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }

      // רק תשובה שמעידה שהמייל באמת נשלח נחשבת להצלחה
      const confirmedSent = Boolean(
        data && data.status === 'success' &&
        (data.emailSent === true || /Email sent/i.test(String(data.message || '')))
      );
      if (confirmedSent) {
        return {
          success: true,
          method: 'webhook',
          message: `המייל נשלח לאייל (${pkg.to}) מהכתובת ${pkg.senderEmail || SENDER_EMAIL} — ישירות מחשבון ה-Gmail שלך.`
        };
      }

      failureReason = data && data.error
        ? String(data.error)
        : data && data.message
          ? String(data.message)
          : `הסקריפט החזיר קוד ${response.status} ולא אישר שהמייל נשלח`;
    } catch (e: any) {
      failureReason = e?.name === 'AbortError'
        ? 'הסקריפט לא הגיב תוך 25 שניות'
        : String(e?.message || e);
    } finally {
      clearTimeout(timer);
    }
    console.warn('Apps Script email send failed:', failureReason);
  }

  // No silent redirect to Gmail: the in-app compose window offers an explicit
  // "open in Gmail" action when the API/webhook can't send automatically.
  return {
    success: false,
    method: 'webhook',
    message: `השליחה האוטומטית לא הצליחה: ${explainSendError(failureReason)}\nאפשר לשלוח עכשיו דרך הכפתור "פתח בנוסח Gmail" שבתחתית החלון — המייל ייפתח מוכן לשליחה מהכתובת ${pkg.senderEmail || SENDER_EMAIL}.`
  };
};
