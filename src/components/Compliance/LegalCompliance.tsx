import React, { useEffect, useRef, useState } from 'react';
import Dexie from 'dexie';
import { X } from 'lucide-react';

export type ClaimAILegalDoc = 'accessibility' | 'privacy' | 'terms' | null;

const CONSENT_KEY = 'claimai_privacy_consent_v1';

export async function wipeAllClaimAILocalData(): Promise<void> {
  try {
    await Dexie.delete('ClaimAIDemoDB');
  } catch { /* ignore */ }
  try {
    const keys = Object.keys(localStorage);
    for (const k of keys) {
      if (k.startsWith('claimai_') && k !== 'claimai_a11y_prefs_v1') {
        localStorage.removeItem(k);
      }
    }
    sessionStorage.clear();
  } catch { /* ignore */ }
}

export const PrivacyStorageBanner: React.FC<{ onOpenPrivacy: () => void }> = ({ onOpenPrivacy }) => {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return !!localStorage.getItem(CONSENT_KEY);
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const save = (allowExternalAi: boolean) => {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({ essential: true, allowExternalAi, updatedAt: '2026-12-04' }));
      localStorage.setItem('claimai_free_web_ai', allowExternalAi ? 'true' : 'false');
    } catch { /* ignore */ }
    setDismissed(true);
  };

  return (
    <aside
      aria-label="הודעת פרטיות ואחסון מקומי"
      dir="rtl"
      className="fixed bottom-5 left-5 z-40 max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-4 text-xs text-slate-200 shadow-2xl"
    >
      <p className="leading-relaxed">
        <strong className="text-white">הדגמה פומבית ופרטיות (תיקון 13):</strong>{' '}
        הנתונים במערכת זו הם <strong>נתוני דמה סינתטיים בלבד</strong> הנשמרים מקומית ב-IndexedDB וב-localStorage.
        קריאות AI חיצוניות (Pollinations / Web) כבויות כברירת מחדל ודורשות אישור מפורש.{' '}
        <button type="button" onClick={onOpenPrivacy} className="font-bold text-blue-400 underline">
          מדיניות פרטיות
        </button>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => save(false)}
          className="rounded-lg bg-blue-600 px-3 py-1.5 font-bold text-white hover:bg-blue-500"
        >
          הבנתי · אחסון מקומי חיוני בלבד
        </button>
        <button
          type="button"
          onClick={() => save(true)}
          className="rounded-lg border border-slate-600 px-3 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
        >
          אפשר גם AI חיצוני בהדגמה
        </button>
      </div>
    </aside>
  );
};

export const LegalComplianceModal: React.FC<{
  doc: ClaimAILegalDoc;
  onClose: () => void;
}> = ({ doc, onClose }) => {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!doc) return;
    prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => closeBtnRef.current?.focus());

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab' && panelRef.current) {
        const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]'));
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (prevFocusRef.current && document.contains(prevFocusRef.current)) {
        prevFocusRef.current.focus();
      }
    };
  }, [doc, onClose]);

  if (!doc) return null;

  const titles: Record<Exclude<ClaimAILegalDoc, null>, string> = {
    accessibility: 'הצהרת נגישות · ת״י 5568 ברמת AA',
    privacy: 'מדיניות פרטיות · תיקון 13 לחוק הגנת הפרטיות',
    terms: 'תנאי שימוש, גילוי הדגמה סינתטית וחוק הספאם (§30א)',
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="claimai-legal-title"
      dir="rtl"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-200 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-3">
          <h2 id="claimai-legal-title" className="text-lg font-bold text-white">{titles[doc]}</h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="סגור חלון משפטי"
            className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-sm leading-relaxed">
          {doc === 'accessibility' && (
            <>
              <p>
                ממשק ההדגמה של <strong>ClaimAI Control Center</strong> הותאם לדרישות{' '}
                <strong>התקן הישראלי ת״י 5568 ברמת AA</strong> והנחיות <strong>WCAG 2.1 AA</strong>.
              </p>
              <ul className="list-disc pr-5 space-y-1">
                <li>תפריט נגישות מובנה (קיצור <code>Alt+A</code>) לשליטה בגודל גופן, ניגודיות גבוהה, גווני אפור, עצירת הנפשות וסמן מוגדל.</li>
                <li>קישור "דלג לתוכן הראשי", תמיכה ב-<code>prefers-reduced-motion</code>, ניווט מקלדת ואזורים סמנטיים ב-RTL.</li>
                <li>רכז נגישות: <strong>אביב אשכנזי</strong> · <a href="mailto:avivashke95@gmail.com" className="text-blue-400 underline">avivashke95@gmail.com</a> · מענה תוך 5 ימי עסקים · עדכון אחרון: 04.12.2026.</li>
              </ul>
            </>
          )}

          {doc === 'privacy' && (
            <>
              <p>
                בהתאם ל<strong>חוק הגנת הפרטיות, התשמ״א-1981 (תיקון 13, 2025)</strong> ותקנות אבטחת מידע התשע״ז-2017:
              </p>
              <ul className="list-disc pr-5 space-y-1">
                <li><strong>יידוע סעיף 11:</strong> זוהי סביבת הדגמה פומבית עם נתונים סינתטיים. הזנת מידע בטפסי ההדגמה היא וולונטרית בלבד; <strong>אין להזין מידע אישי אמיתי של לקוחות צד ג׳</strong>.</li>
                <li><strong>מקום שמירת הנתונים:</strong> הנתונים נשמרים מקומית בדפדפן שלך (IndexedDB + localStorage) בלבד, אלא אם תבחר לחבר ידנית שרת Cloudflare Worker או Google Apps Script משלך.</li>
                <li><strong>עיבוד AI חיצוני:</strong> הפעלת שירותי AI חיצוניים (Pollinations, Groq, Gemini, OpenAI) כבויה כברירת מחדל ומתבצעת רק באישורך המפורש או עם מפתח אישי.</li>
                <li><strong>זכויות עיון ומחיקה (§§13–14):</strong> באפשרותך למחוק את כל בסיס הנתונים המקומי ומפתחות ה-API מהדפדפן מיידית בלחיצה למטה.</li>
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    await wipeAllClaimAILocalData();
                    onClose();
                    window.location.reload();
                  }}
                  className="rounded-lg border border-rose-500/40 bg-rose-600/20 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-600/30"
                >
                  מחק לצמיתות את כל הנתונים והמפתחות מהדפדפן (IndexedDB + localStorage)
                </button>
              </div>
            </>
          )}

          {doc === 'terms' && (
            <>
              <p>
                <strong>גילוי הדגמה פומבית:</strong> כלל הלקוחות, המספרים, התביעות והמשימות המוצגים בגרסה זו הם נתוני דמה סינתטיים לצורכי הדגמה הנדסית בלבד (רישיון MIT).
              </p>
              <p>
                <strong>חוק התקשורת (סעיף 30א — "חוק הספאם"):</strong> הממשק כולל תבניות תקשורת להדגמה (WhatsApp / Email). בכל שימוש עסקי אמת חלה חובה חוקית לוודא קבלת הסכמה מפורשת מראש מהנמען לפני משלוח דבר פרסומת ולאפשר הסרה מיידית.
              </p>
              <p>דין חל: דיני מדינת ישראל · סמכות שיפוט: מחוז תל אביב-יפו · עדכון אחרון: 04.12.2026.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
