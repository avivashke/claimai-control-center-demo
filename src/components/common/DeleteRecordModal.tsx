import React from 'react';
import { AlertTriangle, Trash2, X, Link2, User } from 'lucide-react';
import { LinkedRowRef } from '../../services/deleteLinks';

interface DeleteRecordModalProps {
  isOpen: boolean;
  recordLabel: string;
  sourceLabel: string;
  linkedClient?: { name: string; company?: string } | null;
  linkedRows: LinkedRowRef[];
  localLabel: string;
  syncedLabel: string;
  onCancel: () => void;
  onDeleteLocal: () => void;
  onDeleteSynced: () => void;
}

/**
 * התראה לפני מחיקת רשומה שמסונכרנת למקומות נוספים במערכת.
 * מאפשרת לבחור: מחיקה מהמקום הנוכחי בלבד, או מחיקה מסונכרנת בכל המקומות.
 */
export const DeleteRecordModal: React.FC<DeleteRecordModalProps> = ({
  isOpen,
  recordLabel,
  sourceLabel,
  linkedClient,
  linkedRows,
  localLabel,
  syncedLabel,
  onCancel,
  onDeleteLocal,
  onDeleteSynced
}) => {
  if (!isOpen) return null;

  const totalLinks = (linkedClient ? 1 : 0) + linkedRows.length;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onCancel}
    >
      <div
        dir="rtl"
        className="w-full max-w-lg rounded-2xl bg-slate-900 border border-amber-500/40 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 bg-amber-500/10 border-b border-amber-500/30">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/40 shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">הרשומה מסונכרנת לרשומות נוספות</h3>
              <p className="text-[11px] text-amber-200/80 mt-0.5">
                מחיקה כאן תשפיע גם על {totalLinks} רשומות מקושרות — בחר כיצד להמשיך.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title="ביטול"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3 text-xs text-slate-300">
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
            <span className="text-[11px] text-slate-500 font-semibold block">הרשומה למחיקה</span>
            <span className="text-sm text-white font-bold block">{recordLabel}</span>
            <span className="text-[11px] text-slate-400 block">{sourceLabel}</span>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5" />
              <span>רשומות מקושרות שיושפעו:</span>
            </span>
            <div className="max-h-44 overflow-y-auto space-y-1.5 pl-1">
              {linkedClient && (
                <div className="flex items-center gap-2 p-2 rounded-lg bg-slate-950 border border-blue-500/30">
                  <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <span className="text-[11px] text-slate-200">
                    כרטיס לקוח ב-CRM: <strong className="text-white">{linkedClient.name}</strong>
                    {linkedClient.company ? ` (${linkedClient.company})` : ''}
                  </span>
                </div>
              )}
              {linkedRows.map((link, idx) => (
                <div
                  key={`${link.tableId}-${link.rowId}-${idx}`}
                  className="flex items-center gap-2 p-2 rounded-lg bg-slate-950 border border-slate-800"
                >
                  <Link2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span className="text-[11px] text-slate-300 truncate">
                    <strong className="text-white">{link.tableName}</strong> · {link.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-4 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors"
          >
            ביטול
          </button>
          <div className="flex flex-col sm:flex-row items-stretch gap-2">
            <button
              type="button"
              onClick={onDeleteLocal}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-xs font-bold border border-amber-500/40 transition-colors"
              title="הרשומות המקושרות יישארו כפי שהן"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{localLabel}</span>
            </button>
            <button
              type="button"
              onClick={onDeleteSynced}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-950/40 transition-colors"
              title="יימחקו גם כל הרשומות המקושרות"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{syncedLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
