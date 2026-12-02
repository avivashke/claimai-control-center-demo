import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  Settings2,
  Sparkles,
  Users,
  X
} from 'lucide-react';
import { Client } from '../../types';
import {
  buildGoogleCalendarTemplateUrl,
  createCalendarEvent,
  getGoogleClientId,
  isCalendarConfigured,
  listCalendarEventsForDay,
  requestCalendarAccess,
  setGoogleClientId,
  CalendarEvent
} from '../../services/googleCalendarService';
import { isGoogleNotConnectedError } from '../../services/googleOAuthService';

interface ReminderModalProps {
  client: Client;
  noteText?: string;
  onClose: () => void;
  onCreated?: (event: CalendarEvent) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseLocal = (dateStr: string, time: string) => new Date(`${dateStr}T${time}:00`);
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const fmtHour = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dayLabel = (dateStr: string) => {
  const d = new Date(`${dateStr}T12:00:00`);
  return d.toLocaleDateString('he-IL', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
};

export const ReminderModal: React.FC<ReminderModalProps> = ({ client, noteText = '', onClose, onCreated }) => {
  const tomorrow = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d;
  }, []);

  const [title, setTitle] = useState(
    `תזכורת: ${client.name || 'לקוח'}${client.company ? ` (${client.company})` : ''} — ${(noteText || 'שיחה ומעקב').slice(0, 60)}`
  );
  const [description, setDescription] = useState(
    [
      noteText ? `הערה מהכרטיס:\n${noteText}` : '',
      `לקוח: ${client.name}${client.company ? ` · ${client.company}` : ''}`,
      client.phone ? `טלפון: ${client.phone}` : '',
      client.email ? `אימייל: ${client.email}` : ''
    ].filter(Boolean).join('\n\n')
  );
  const [date, setDate] = useState(toDateInput(tomorrow));
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('10:30');
  const [location, setLocation] = useState('');
  const [inviteClient, setInviteClient] = useState(false);

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [eventsError, setEventsError] = useState('');
  const [needsConsent, setNeedsConsent] = useState(false);
  const [configured, setConfigured] = useState(isCalendarConfigured());
  const [clientIdInput, setClientIdInput] = useState(getGoogleClientId());
  const [showSetup, setShowSetup] = useState(!isCalendarConfigured());

  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createdEvent, setCreatedEvent] = useState<CalendarEvent | null>(null);
  const [showOverlapConfirm, setShowOverlapConfirm] = useState(false);

  useEffect(() => {
    setShowSetup(!configured);
  }, [configured]);

  const loadDay = async (silent = true) => {
    if (!configured) return;
    setIsLoadingEvents(true);
    setEventsError('');
    try {
      const list = await listCalendarEventsForDay(new Date(`${date}T12:00:00`), { silent });
      setEvents(list);
      setNeedsConsent(false);
    } catch (err: any) {
      setEvents([]);
      if (isGoogleNotConnectedError(err)) setNeedsConsent(true);
      else setEventsError(err?.message || String(err));
    } finally {
      setIsLoadingEvents(false);
    }
  };

  useEffect(() => {
    if (!configured) return;
    loadDay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, configured]);

  const dayEvents = useMemo(
    () => events
      .filter(e => !e.allDay)
      .sort((a, b) => a.start.getTime() - b.start.getTime()),
    [events]
  );

  const proposal = useMemo(() => {
    if (!date || !startTime || !endTime) return null;
    const start = parseLocal(date, startTime);
    const end = parseLocal(date, endTime);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
    if (end.getTime() <= start.getTime()) return null;
    return { start, end };
  }, [date, startTime, endTime]);

  // אפס את אישור החפיפה כאשר השעה/תאריך משתנים
  useEffect(() => {
    setShowOverlapConfirm(false);
  }, [proposal]);

  const conflicts = useMemo(() => {
    if (!proposal) return [];
    return dayEvents.filter(e => e.start < proposal.end && e.end > proposal.start);
  }, [dayEvents, proposal]);

  const suggestions = useMemo(() => {
    const start = new Date(`${date}T09:00:00`);
    if (Number.isNaN(start.getTime())) return [];
    const durationMinutes = proposal
      ? Math.max(15, Math.round((proposal.end.getTime() - proposal.start.getTime()) / 60000))
      : 30;
    const windowEnd = new Date(`${date}T20:00:00`);
    const result: { start: Date; end: Date }[] = [];
    for (let t = start.getTime(); t + durationMinutes * 60000 <= windowEnd.getTime(); t += 30 * 60000) {
      const slotStart = new Date(t);
      const slotEnd = new Date(t + durationMinutes * 60000);
      const busy = dayEvents.some(e => e.start < slotEnd && e.end > slotStart);
      if (!busy) result.push({ start: slotStart, end: slotEnd });
      if (result.length >= 3) break;
    }
    return result;
  }, [date, dayEvents, proposal]);

  const applySuggestion = (slot: { start: Date; end: Date }) => {
    setStartTime(toTime(slot.start));
    setEndTime(toTime(slot.end));
  };

  const handleConnect = async () => {
    setEventsError('');
    try {
      await requestCalendarAccess();
      setConfigured(true);
      setNeedsConsent(false);
      await loadDay(false);
    } catch (err: any) {
      setEventsError(err?.message || String(err));
    }
  };

  const handleCreate = async () => {
    if (!proposal) {
      setCreateError('שעת הסיום חייבת להיות אחרי שעת ההתחלה');
      return;
    }
    // אם קיימת חפיפה עם אירועים קיימים — הצג אישור לפני יצירה
    if (conflicts.length > 0 && !showOverlapConfirm) {
      setShowOverlapConfirm(true);
      return;
    }
    setShowOverlapConfirm(false);
    setIsCreating(true);
    setCreateError('');
    try {
      const event = await createCalendarEvent({
        title: title.trim() || 'תזכורת',
        description,
        location,
        start: `${date}T${startTime}`,
        end: `${date}T${endTime}`,
        attendees: inviteClient && client.email ? [client.email] : []
      });
      setCreatedEvent(event);
      onCreated?.(event);
      setEvents(prev => [...prev, event]);
    } catch (err: any) {
      setCreateError(err?.message || String(err));
    } finally {
      setIsCreating(false);
    }
  };

  const fallbackUrl = proposal
    ? buildGoogleCalendarTemplateUrl(title, `${description}${location ? `\n\nמיקום: ${location}` : ''}`, proposal.start, proposal.end, location)
    : '';

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="relative bg-slate-900 border border-emerald-500/30 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">קביעת תזכורת ביומן Google</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                נשמר ישירות ליומן Google שלך · {client.name}{client.company ? ` · ${client.company}` : ''}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-0">
          {/* Left: form */}
          <div className="p-4 sm:p-5 space-y-3 border-b lg:border-b-0 lg:border-l border-slate-800">
            {!configured && (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                  <Settings2 className="w-4 h-4" />
                  <span>חיבור ליומן Google טרם הוגדר</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  הזן Google OAuth Client ID (אותו Client ID של שליחת המייל) עם הרשאת Calendar API,
                  ותוכל לראות את הפגישות של היום ולשמור תזכורות ישירות ליומן.
                </p>
                <div className="flex items-center gap-2">
                  <input
                    dir="ltr"
                    value={clientIdInput}
                    onChange={(e) => setClientIdInput(e.target.value)}
                    placeholder="xxxxx.apps.googleusercontent.com"
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg p-2 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => { setGoogleClientId(clientIdInput); setConfigured(!!clientIdInput.trim()); }}
                    className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    שמור
                  </button>
                </div>
              </div>
            )}

            {createdEvent ? (
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-2">
                <div className="flex items-center gap-2 text-emerald-300 text-sm font-bold">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>התזכורת נקבעה ביומן Google</span>
                </div>
                <div className="text-xs text-slate-300">
                  <div className="font-bold text-white">{createdEvent.title}</div>
                  <div>{dayLabel(date)} · {startTime}–{endTime}</div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  {createdEvent.htmlLink && (
                    <a
                      href={createdEvent.htmlLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold border border-slate-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
                      פתח ביומן Google
                    </a>
                  )}
                  <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer">
                    סגור
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-400">כותרת התזכורת</label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400">תאריך</label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400">מיקום</label>
                    <input
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="משרד / זום / טלפון"
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400">משעה</label>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400">עד שעה</label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-400">תיאור (יישלח עם התזכורת)</label>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 whitespace-pre-wrap"
                  />
                </div>

                {client.email && (
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={inviteClient}
                      onChange={(e) => setInviteClient(e.target.checked)}
                      className="accent-emerald-600 w-3.5 h-3.5"
                    />
                    <Users className="w-3.5 h-3.5 text-slate-400" />
                    <span>שלח הזמנה גם ל-{client.email}</span>
                  </label>
                )}

                {conflicts.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-[11px] text-amber-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>התנגשות עם {conflicts.length > 1 ? `${conflicts.length} פגישות` : 'פגישה'} באותו זמן</span>
                    </div>
                    {conflicts.map(c => (
                      <div key={c.id} className="text-amber-100/90">• {fmtHour(c.start)}–{fmtHour(c.end)} · {c.title}</div>
                    ))}
                    {suggestions.length > 0 && (
                      <div className="pt-1.5 flex items-center gap-1.5 flex-wrap">
                        <Sparkles className="w-3 h-3 text-amber-300" />
                        <span className="font-semibold">שעות פנויות:</span>
                        {suggestions.map(s => (
                          <button
                            key={s.start.toISOString()}
                            type="button"
                            onClick={() => applySuggestion(s)}
                            className="px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/35 text-amber-100 border border-amber-400/40 font-mono cursor-pointer"
                          >
                            {toTime(s.start)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {createError && (
                  <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-[11px] text-rose-300 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{createError}</span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: day agenda */}
          <div className="p-4 sm:p-5 space-y-3 bg-slate-950/60">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  הפגישות שלך ביום זה
                </h3>
                <p className="text-[10px] text-slate-400 mt-0.5">{dayLabel(date)}</p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(`${date}T12:00:00`);
                    d.setDate(d.getDate() - 1);
                    setDate(toDateInput(d));
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="יום קודם"
                >
                  <ChevronLeft className="w-3.5 h-3.5 rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date(`${date}T12:00:00`);
                    d.setDate(d.getDate() + 1);
                    setDate(toDateInput(d));
                  }}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="יום הבא"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => loadDay(false)}
                  disabled={!configured || isLoadingEvents}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 cursor-pointer"
                  title="רענן מול Google Calendar"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingEvents ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {!configured ? (
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed space-y-2">
                <p>כדי לראות את היומן כאן, צריך לחבר את החשבון:</p>
                <button
                  type="button"
                  onClick={handleConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  חבר את יומן Google
                </button>
                <p className="text-[10px] text-slate-500">
                  תיפתח הרשאה של Google לאירועים ביומן. הנתונים נקראים ישירות מה-API שלך.
                </p>
              </div>
            ) : needsConsent && !isLoadingEvents ? (
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed space-y-2">
                <p>כדי לראות כאן את הפגישות של אותו יום, אשר גישה ליומן Google (פעם אחת):</p>
                <button
                  type="button"
                  onClick={handleConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  חבר את יומן Google
                </button>
              </div>
            ) : isLoadingEvents ? (
              <div className="p-6 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
                טוען את הפגישות מהיומן...
              </div>
            ) : eventsError ? (
              <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40 text-[11px] text-rose-300 space-y-2">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>לא ניתן לקרוא את היומן</span>
                </div>
                <p className="text-rose-200/90 leading-relaxed">{eventsError}</p>
                <button
                  type="button"
                  onClick={handleConnect}
                  className="px-3 py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/50 border border-rose-500/40 text-rose-100 font-bold cursor-pointer"
                >
                  חבר מחדש את יומן Google
                </button>
              </div>
            ) : dayEvents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 bg-slate-900/60 rounded-xl border border-slate-800">
                אין פגישות ביומן ביום זה — השעה פנויה.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[320px] overflow-y-auto pl-1">
                {dayEvents.map(ev => {
                  const isConflict = conflicts.some(c => c.id === ev.id);
                  return (
                    <div
                      key={ev.id}
                      className={`p-2.5 rounded-lg border text-[11px] ${
                        isConflict
                          ? 'bg-rose-950/40 border-rose-500/50'
                          : 'bg-slate-900 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-slate-300">{fmtHour(ev.start)}–{fmtHour(ev.end)}</span>
                        {ev.location && (
                          <span className="flex items-center gap-1 text-[10px] text-slate-500 truncate">
                            <MapPin className="w-3 h-3" />
                            {ev.location}
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-white mt-0.5 truncate">{ev.title}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {dayEvents.length > 0 && (
              <p className="text-[10px] text-slate-500">
                מוצגים {dayEvents.length} אירועים מהיומן הראשי. פגישות מיומנים משותפים שאינן מסומנות לא יופיעו.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between gap-2 flex-wrap">
          <a
            href={fallbackUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold border border-slate-700 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
            פתח בנוסח Google Calendar
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              סגור
            </button>
            {!createdEvent && (
              <button
                type="button"
                onClick={handleCreate}
                disabled={isCreating || !proposal}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-emerald-600/30 transition-all cursor-pointer"
              >
                {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />}
                <span>{isCreating ? 'קובע תזכורת...' : 'קבע תזכורת ביומן Google'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Overlap confirmation dialog */}
        {showOverlapConfirm && conflicts.length > 0 && (
          <div
            className="absolute inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            dir="rtl"
            onClick={(e) => { if (e.target === e.currentTarget) setShowOverlapConfirm(false); }}
          >
            <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-md shadow-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-amber-300 text-sm font-bold">
                <AlertCircle className="w-5 h-5 text-amber-400" />
                <span>התזכורת חופפת לאירועים קיימים</span>
              </div>
              <p className="text-[12px] text-slate-300 leading-relaxed">
                התזכורת المבוקשת ({startTime}–{endTime}) חופפת לאירועים הבאים ביומן:
              </p>
              <ul className="space-y-1.5">
                {conflicts.map(c => (
                  <li key={c.id} className="p-2 rounded-lg bg-rose-950/40 border border-rose-500/40 text-[11px] text-rose-100">
                    <span className="font-mono text-rose-200">{fmtHour(c.start)}–{fmtHour(c.end)}</span>
                    <span className="mx-1.5 text-rose-300/60">·</span>
                    <span className="font-bold">{c.title}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-slate-400">
                האם לקבוע את התזכורת בכל זאת, על אף החפיפה?
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowOverlapConfirm(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  בטל
                </button>
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={handleCreate}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold shadow-md transition-all cursor-pointer"
                >
                  {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />}
                  <span>{isCreating ? 'קובע...' : 'קבע בכל זאת'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
