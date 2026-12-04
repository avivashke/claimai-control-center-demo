import React, { useEffect, useRef, useState } from 'react';
import { Accessibility, RotateCcw, X } from 'lucide-react';

interface A11yPrefs {
  fontScale: number;
  highContrast: boolean;
  grayscale: boolean;
  highlightLinks: boolean;
  readableFont: boolean;
  reducedMotion: boolean;
  largeCursor: boolean;
}

const STORAGE_KEY = 'claimai_a11y_prefs_v1';
const DEFAULT_PREFS: A11yPrefs = {
  fontScale: 100,
  highContrast: false,
  grayscale: false,
  highlightLinks: false,
  readableFont: false,
  reducedMotion: false,
  largeCursor: false,
};

function loadPrefs(): A11yPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : { ...DEFAULT_PREFS };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function applyPrefs(p: A11yPrefs) {
  const root = document.documentElement;
  root.style.fontSize = `${Math.round((p.fontScale / 100) * 16)}px`;
  root.dataset.a11yContrast = p.highContrast ? 'high' : 'normal';
  root.dataset.a11yGrayscale = p.grayscale ? 'true' : 'false';
  root.dataset.a11yLinks = p.highlightLinks ? 'true' : 'false';
  root.dataset.a11yReadable = p.readableFont ? 'true' : 'false';
  root.dataset.a11yReducedMotion = p.reducedMotion ? 'true' : 'false';
  root.dataset.a11yCursor = p.largeCursor ? 'large' : 'normal';
}

export const AccessibilityWidget: React.FC<{
  onOpenStatement: () => void;
  externalOpen?: boolean;
  onExternalClose?: () => void;
}> = ({ onOpenStatement, externalOpen, onExternalClose }) => {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<A11yPrefs>(() => loadPrefs());
  const fabRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const isOpen = open || !!externalOpen;

  useEffect(() => {
    applyPrefs(prefs);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch { /* ignore */ }
  }, [prefs]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'a' || e.key === 'A' || e.key === 'ש')) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  const close = () => {
    setOpen(false);
    onExternalClose?.();
    requestAnimationFrame(() => fabRef.current?.focus());
  };

  useEffect(() => {
    if (!isOpen) return;
    requestAnimationFrame(() => closeBtnRef.current?.focus());
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const items = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')
        );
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
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen]);

  const toggle = (key: keyof Omit<A11yPrefs, 'fontScale'>) =>
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <>
      <button
        ref={fabRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="פתח תפריט נגישות (Alt+A)"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-1.5 rounded-full border border-blue-500/40 bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-white shadow-xl hover:bg-slate-800 transition-colors"
      >
        <Accessibility className="w-4 h-4 text-blue-400" aria-hidden="true" />
        <span>נגישות</span>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="claimai-a11y-title"
          dir="rtl"
          onClick={close}
        >
          <div
            ref={panelRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h2 id="claimai-a11y-title" className="text-lg font-bold text-white">תפריט נגישות · ClaimAI</h2>
                <p className="text-xs text-slate-300">ת״י 5568 ברמת AA · קיצור מקלדת: Alt + A</p>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={close}
                aria-label="סגור תפריט נגישות"
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5">
              <span className="text-sm font-medium">גודל גופן ({prefs.fontScale}%)</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="הקטן גופן"
                  onClick={() => setPrefs((p) => ({ ...p, fontScale: Math.max(90, p.fontScale - 10) }))}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-white"
                >
                  א-
                </button>
                <button
                  type="button"
                  aria-label="אפס גודל גופן"
                  onClick={() => setPrefs((p) => ({ ...p, fontScale: 100 }))}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-white"
                >
                  100%
                </button>
                <button
                  type="button"
                  aria-label="הגדל גופן"
                  onClick={() => setPrefs((p) => ({ ...p, fontScale: Math.min(140, p.fontScale + 10) }))}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-bold text-white"
                >
                  א+
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {([
                ['highContrast', 'ניגודיות גבוהה'],
                ['grayscale', 'גווני אפור'],
                ['highlightLinks', 'הדגשת קישורים וכותרות'],
                ['readableFont', 'גופן קריא'],
                ['reducedMotion', 'עצירת הנפשות'],
                ['largeCursor', 'סמן עכבר מוגדל'],
              ] as const).map(([key, label]) => {
                const active = prefs[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggle(key)}
                    className={`rounded-xl border px-3 py-2.5 text-right text-xs font-semibold transition ${
                      active
                        ? 'border-blue-500 bg-blue-600/20 text-blue-200'
                        : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setPrefs({ ...DEFAULT_PREFS })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                איפוס הגדרות
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  onOpenStatement();
                }}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                הצהרת נגישות
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
