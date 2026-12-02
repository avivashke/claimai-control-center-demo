import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  RefreshCw,
  Settings2,
  Video
} from 'lucide-react';
import {
  CalendarEvent,
  getGoogleClientId,
  isCalendarConfigured,
  listCalendarEvents,
  requestCalendarAccess,
  setGoogleClientId
} from '../../services/googleCalendarService';
import { isGoogleNotConnectedError } from '../../services/googleOAuthService';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const atNoon = (d: Date) => {
  const copy = new Date(d);
  copy.setHours(12, 0, 0, 0);
  return copy;
};
const startOfDay = (d: Date) => {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
};
const addDays = (d: Date, days: number) => {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
};
// שבוע מתחיל ביום ראשון (ברירת המחדל ב-Google Calendar)
const startOfWeek = (d: Date) => addDays(startOfDay(d), -startOfDay(d).getDay());
const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);

const START_HOUR = 7;
const END_HOUR = 21;
const HOUR_HEIGHT = 56;

type ViewMode = 'day' | 'week' | 'month';

const VIEWS: { id: ViewMode; label: string }[] = [
  { id: 'day', label: 'יום' },
  { id: 'week', label: 'שבוע' },
  { id: 'month', label: 'חודש' }
];

const dayTitle = (d: Date) => d.toLocaleDateString('he-IL', {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric'
});

const shortDate = (d: Date) => d.toLocaleDateString('he-IL', { day: '2-digit', month: 'short' });
const weekdayShort = (d: Date) => d.toLocaleDateString('he-IL', { weekday: 'short' });
const monthTitle = (d: Date) => d.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });

interface LanedEvent {
  event: CalendarEvent;
  top: number;
  height: number;
  lane: number;
  lanes: number;
  startsBefore: boolean;
  endsAfter: boolean;
}

const layoutEvents = (events: CalendarEvent[]): LanedEvent[] => {
  const timed = events
    .filter(e => !e.allDay)
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const result: LanedEvent[] = [];
  let group: CalendarEvent[] = [];
  let groupEnd = 0;

  const flush = () => {
    if (group.length === 0) return;
    const laneEnds: number[] = [];
    const laneOf = new Map<string, number>();
    group.forEach(ev => {
      const startMs = ev.start.getTime();
      let lane = laneEnds.findIndex(end => end <= startMs);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(ev.end.getTime());
      } else {
        laneEnds[lane] = ev.end.getTime();
      }
      laneOf.set(ev.id, lane);
    });
    group.forEach(ev => {
      const dayStart = new Date(ev.start);
      dayStart.setHours(START_HOUR, 0, 0, 0);
      const startMinutes = (ev.start.getTime() - dayStart.getTime()) / 60000;
      const endMinutes = (ev.end.getTime() - dayStart.getTime()) / 60000;
      const top = Math.max(0, (startMinutes / 60) * HOUR_HEIGHT);
      const height = Math.max(22, ((Math.min(endMinutes, (END_HOUR - START_HOUR) * 60) - Math.max(startMinutes, 0)) / 60) * HOUR_HEIGHT);
      result.push({
        event: ev,
        top,
        height,
        lane: laneOf.get(ev.id) || 0,
        lanes: Math.max(1, laneEnds.length),
        startsBefore: ev.start.getHours() < START_HOUR,
        endsAfter: ev.end.getHours() > END_HOUR || (ev.end.getHours() === END_HOUR && ev.end.getMinutes() > 0)
      });
    });
    group = [];
    groupEnd = 0;
  };

  timed.forEach(ev => {
    if (group.length > 0 && ev.start.getTime() >= groupEnd) flush();
    group.push(ev);
    groupEnd = Math.max(groupEnd, ev.end.getTime());
  });
  flush();

  return result;
};

export const GoogleCalendarDayView: React.FC = () => {
  const [view, setView] = useState<ViewMode>('day');
  const [date, setDate] = useState<Date>(() => atNoon(new Date()));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [needsConsent, setNeedsConsent] = useState(false);
  const [configured, setConfigured] = useState(isCalendarConfigured());
  const [clientIdInput, setClientIdInput] = useState(getGoogleClientId());
  const [showSetup, setShowSetup] = useState(!isCalendarConfigured());
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const range = useMemo(() => {
    if (view === 'day') {
      const start = startOfDay(date);
      return { start, end: addDays(start, 1) };
    }
    if (view === 'week') {
      const start = startOfWeek(date);
      return { start, end: addDays(start, 7) };
    }
    const start = startOfMonth(date);
    return { start, end: new Date(start.getFullYear(), start.getMonth() + 1, 1) };
  }, [date, view]);

  const load = useCallback(async (silent = true) => {
    if (!configured) return;
    setIsLoading(true);
    setError('');
    try {
      const list = await listCalendarEvents(range.start, range.end, { silent });
      setEvents(list);
      setNeedsConsent(false);
    } catch (err: any) {
      setEvents([]);
      if (isGoogleNotConnectedError(err)) setNeedsConsent(true);
      else setError(err?.message || String(err));
    } finally {
      setIsLoading(false);
    }
  }, [range.start, range.end, configured]);

  useEffect(() => {
    load();
  }, [load]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    events.forEach(ev => {
      const key = toDateInput(ev.start);
      const list = map.get(key);
      if (list) list.push(ev);
      else map.set(key, [ev]);
    });
    map.forEach(list => list.sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.start.getTime() - b.start.getTime();
    }));
    return map;
  }, [events]);

  const dayEvents = useMemo(
    () => eventsByDay.get(toDateInput(date)) || [],
    [eventsByDay, date]
  );

  const allDay = useMemo(() => dayEvents.filter(e => e.allDay), [dayEvents]);
  const laned = useMemo(() => layoutEvents(dayEvents), [dayEvents]);

  const isToday = toDateInput(date) === toDateInput(now);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(range.start, i)),
    [range.start]
  );

  const monthDays = useMemo(() => {
    const gridStart = startOfWeek(startOfMonth(date));
    return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  }, [date]);

  const shift = (delta: number) => {
    const next = new Date(date);
    if (view === 'day') next.setDate(next.getDate() + delta);
    else if (view === 'week') next.setDate(next.getDate() + delta * 7);
    else next.setMonth(next.getMonth() + delta);
    setDate(atNoon(next));
  };

  const openDay = (d: Date) => {
    setDate(atNoon(d));
    setView('day');
  };

  const handleConnect = async () => {
    setError('');
    try {
      await requestCalendarAccess();
      setConfigured(true);
      setNeedsConsent(false);
      setIsLoading(true);
      const list = await listCalendarEvents(range.start, range.end);
      setEvents(list);
      setIsLoading(false);
    } catch (err: any) {
      setIsLoading(false);
      setError(err?.message || String(err));
    }
  };

  const nowTop = ((now.getHours() + now.getMinutes() / 60) - START_HOUR) * HOUR_HEIGHT;
  const showNowLine = isToday && view === 'day' && nowTop >= 0 && nowTop <= (END_HOUR - START_HOUR) * HOUR_HEIGHT;

  const headerTitle =
    view === 'day'
      ? `${dayTitle(date)}${isToday ? ' · היום' : ''}`
      : view === 'week'
        ? `${shortDate(range.start)} – ${shortDate(addDays(range.end, -1))}`
        : monthTitle(date);

  const openEvent = (ev: CalendarEvent) => {
    if (ev.htmlLink) window.open(ev.htmlLink, '_blank');
  };

  return (
    <div className="rounded-2xl bg-slate-900/70 border border-slate-800 shadow-xl overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-950/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
              היומן שלי · Google Calendar
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-300 border border-blue-500/25">
                {events.length} אירועים
              </span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">{headerTitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center rounded-lg bg-slate-800 border border-slate-700 p-0.5">
            {VIEWS.map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setView(v.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  view === v.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white hover:bg-slate-700'
                }`}
                title={`תצוגת ${v.label}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => shift(-1)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
            title={view === 'day' ? 'יום קודם' : view === 'week' ? 'שבוע קודם' : 'חודש קודם'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDate(atNoon(new Date()))}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700 cursor-pointer"
          >
            היום
          </button>
          <button
            type="button"
            onClick={() => shift(1)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
            title={view === 'day' ? 'יום הבא' : view === 'week' ? 'שבוע הבא' : 'חודש הבא'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => load(false)}
            disabled={!configured || isLoading}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 border border-slate-700 cursor-pointer"
            title="רענן מיומן Google"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          {configured ? (
            <span className="px-2 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
              מחובר ליומן Google
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowSetup(true)}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
            >
              חבר יומן Google
            </button>
          )}
        </div>
      </div>

      {!configured || showSetup ? (
        <div className="p-4 space-y-3">
          <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/30 text-[11px] text-slate-300 leading-relaxed space-y-2">
            <div className="flex items-center gap-2 text-amber-300 font-bold">
              <Settings2 className="w-4 h-4" />
              <span>חיבור יומן Google</span>
            </div>
            <p>
              הזן את ה-Google OAuth Client ID של המערכת (עם Gmail API + Google Calendar API מופעלים בפרויקט Google Cloud).
              בהרשאה הראשונה Google יבקש גישה לאירועים ביומן, ומכאן והלאה התצוגה נטענת אוטומטית.
            </p>
            <div className="flex items-center gap-2">
              <input
                dir="ltr"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                placeholder="xxxxx.apps.googleusercontent.com"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg p-2 text-[11px] text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  setGoogleClientId(clientIdInput);
                  setConfigured(!!clientIdInput.trim());
                  setShowSetup(false);
                }}
                className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
              >
                שמור
              </button>
            </div>
            {configured && (
              <button
                type="button"
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                חבר את החשבון
              </button>
            )}
          </div>
        </div>
      ) : needsConsent && !isLoading ? (
        <div className="p-4">
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-[11px] text-slate-400 leading-relaxed">
            <p className="text-slate-300 font-bold">היומן טרם חובר לחשבון Google</p>
            <p>לאחר אישור הגישה הפגישות יוצגו כאן אוטומטית, כולל פגישות שנוצרו מחוץ למערכת.</p>
            <button
              type="button"
              onClick={handleConnect}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              חבר את יומן Google
            </button>
          </div>
        </div>
      ) : error ? (
        <div className="p-4">
          <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40 text-[11px] text-rose-300 space-y-2">
            <div className="flex items-center gap-1.5 font-bold">
              <AlertCircle className="w-4 h-4" />
              <span>לא ניתן לטעון את היומן</span>
            </div>
            <p className="text-rose-200/90 leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={handleConnect}
              className="px-3 py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/50 border border-rose-500/40 text-rose-100 font-bold cursor-pointer"
            >
              חבר מחדש
            </button>
          </div>
        </div>
      ) : isLoading && events.length === 0 ? (
        <div className="p-10 flex flex-col items-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
          טוען את היומן שלך...
        </div>
      ) : view === 'day' ? (
        <div className="p-4">
          {allDay.length > 0 && (
            <div className="mb-2 flex items-start gap-2 flex-wrap">
              <span className="text-[10px] text-slate-500 font-bold pt-1">כל היום</span>
              {allDay.map(ev => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => openEvent(ev)}
                  className="px-2 py-0.5 rounded-md bg-blue-500/15 border border-blue-500/30 text-blue-200 text-[10px] font-semibold"
                >
                  {ev.title}
                </button>
              ))}
            </div>
          )}

          <div className="max-h-[520px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/40">
            <div className="flex">
              {/* Hour labels */}
              <div className="w-12 shrink-0 border-l border-slate-800">
                {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                  <div key={i} style={{ height: HOUR_HEIGHT }} className="relative">
                    <span className="absolute -top-2 left-1 text-[10px] font-mono text-slate-500">
                      {pad(START_HOUR + i)}:00
                    </span>
                  </div>
                ))}
              </div>

              {/* Grid */}
              <div className="relative flex-1" style={{ height: (END_HOUR - START_HOUR) * HOUR_HEIGHT }}>
                {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                  <div
                    key={i}
                    className="border-t border-slate-800/70"
                    style={{ height: HOUR_HEIGHT }}
                  />
                ))}

                {showNowLine && (
                  <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top: nowTop }}>
                    <div className="h-px bg-rose-500" />
                    <div className="absolute -top-2 right-1 px-1 rounded bg-rose-600 text-[9px] font-bold text-white">
                      {fmtTime(now)}
                    </div>
                  </div>
                )}

                {laned.length === 0 && !isLoading && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center text-xs text-slate-500 space-y-1">
                      <Clock className="w-6 h-6 mx-auto text-slate-600" />
                      <p>אין פגישות ביומן ביום זה</p>
                      <p className="text-[10px] text-slate-600">פתח כרטיס לקוח ולחץ "תזכורת ביומן" כדי לקבוע פגישה</p>
                    </div>
                  </div>
                )}

                {laned.map(({ event, top, height, lane, lanes, startsBefore, endsAfter }) => {
                  const width = 100 / lanes;
                  return (
                    <button
                      key={event.id}
                      type="button"
                      onClick={() => openEvent(event)}
                      className="absolute z-10 rounded-lg bg-gradient-to-l from-blue-600/80 to-indigo-600/70 hover:from-blue-500 hover:to-indigo-500 border border-blue-400/40 text-right shadow-md transition-colors overflow-hidden px-1.5 py-1 group"
                      style={{
                        top,
                        height,
                        width: `calc(${width}% - 2px)`,
                        insetInlineStart: `${lane * width}%`,
                        marginInlineStart: 1
                      }}
                      title={`${event.title} · ${fmtTime(event.start)}–${fmtTime(event.end)}`}
                    >
                      <div className="flex items-center gap-1 text-[9px] text-blue-50/90 font-mono">
                        {startsBefore || endsAfter ? <span>~</span> : null}
                        {fmtTime(event.start)}–{fmtTime(event.end)}
                        {event.meetLink && <Video className="w-2.5 h-2.5 text-blue-100" />}
                        {event.htmlLink && <ExternalLink className="w-2.5 h-2.5 text-blue-100 ml-auto opacity-0 group-hover:opacity-100" />}
                      </div>
                      <div className="text-[11px] font-bold text-white truncate">{event.title}</div>
                      {height > 48 && event.location && (
                        <div className="flex items-center gap-0.5 text-[9px] text-blue-100/80 truncate">
                          <MapPin className="w-2.5 h-2.5" />
                          {event.location}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 mt-2">
            התצוגה נקראת ישירות מיומן ה-Google של החשבון המחובר. לחיצה על פגישה פותחת אותה ב-Google.
          </p>
        </div>
      ) : view === 'week' ? (
        <div className="p-3">
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/40">
            <div className="min-w-[760px]">
              {/* Week header */}
              <div className="flex border-b border-slate-800">
                <div className="w-12 shrink-0" />
                {weekDays.map((d, i) => {
                  const key = toDateInput(d);
                  const cellIsToday = key === toDateInput(now);
                  const count = (eventsByDay.get(key) || []).length;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => openDay(d)}
                      className={`flex-1 min-w-0 py-1.5 px-1 text-center border-l border-slate-800 first:border-l-0 transition-colors cursor-pointer ${
                        cellIsToday ? 'bg-blue-500/10' : 'hover:bg-slate-800/60'
                      }`}
                      title={`פתח את ${dayTitle(d)}`}
                    >
                      <div className="text-[10px] font-semibold text-slate-400">{weekdayShort(d)}</div>
                      <div className={`text-sm font-bold ${cellIsToday ? 'text-blue-300' : 'text-white'}`}>{d.getDate()}</div>
                      {count > 0 && <div className="text-[9px] text-slate-500">{count} אירועים</div>}
                    </button>
                  );
                })}
              </div>

              {/* All-day row */}
              {weekDays.some(d => (eventsByDay.get(toDateInput(d)) || []).some(e => e.allDay)) && (
                <div className="flex border-b border-slate-800 bg-slate-900/40">
                  <div className="w-12 shrink-0 flex items-center justify-center text-[9px] text-slate-500 font-bold">כל היום</div>
                  {weekDays.map(d => (
                    <div key={toDateInput(d)} className="flex-1 min-w-0 border-l border-slate-800 first:border-l-0 p-0.5 space-y-0.5">
                      {(eventsByDay.get(toDateInput(d)) || []).filter(e => e.allDay).map(ev => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => openEvent(ev)}
                          className="block w-full truncate text-right px-1 py-0.5 rounded bg-indigo-500/20 border border-indigo-500/30 text-indigo-100 text-[9px] font-semibold"
                          title={ev.title}
                        >
                          {ev.title}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {/* Week grid */}
              <div className="flex max-h-[520px] overflow-y-auto">
                <div className="w-12 shrink-0 border-l border-slate-800">
                  {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                    <div key={i} style={{ height: HOUR_HEIGHT }} className="relative">
                      <span className="absolute -top-2 left-1 text-[10px] font-mono text-slate-500">
                        {pad(START_HOUR + i)}:00
                      </span>
                    </div>
                  ))}
                </div>

                {weekDays.map(d => {
                  const key = toDateInput(d);
                  const dayLaned = layoutEvents((eventsByDay.get(key) || []).filter(e => !e.allDay));
                  const cellIsToday = key === toDateInput(now);
                  const cellNowTop = ((now.getHours() + now.getMinutes() / 60) - START_HOUR) * HOUR_HEIGHT;
                  return (
                    <div
                      key={key}
                      className={`relative flex-1 min-w-0 border-l border-slate-800 first:border-l-0 ${cellIsToday ? 'bg-blue-500/5' : ''}`}
                      style={{ height: (END_HOUR - START_HOUR) * HOUR_HEIGHT }}
                    >
                      {Array.from({ length: END_HOUR - START_HOUR }, (_, i) => (
                        <div key={i} className="border-t border-slate-800/70" style={{ height: HOUR_HEIGHT }} />
                      ))}

                      {cellIsToday && cellNowTop >= 0 && cellNowTop <= (END_HOUR - START_HOUR) * HOUR_HEIGHT && (
                        <div className="absolute left-0 right-0 z-20 pointer-events-none" style={{ top: cellNowTop }}>
                          <div className="h-px bg-rose-500" />
                        </div>
                      )}

                      {dayLaned.map(({ event, top, height, lane, lanes }) => {
                        const width = 100 / lanes;
                        return (
                          <button
                            key={event.id}
                            type="button"
                            onClick={() => openEvent(event)}
                            className="absolute z-10 rounded bg-gradient-to-l from-blue-600/85 to-indigo-600/75 hover:from-blue-500 hover:to-indigo-500 border border-blue-400/40 text-right shadow overflow-hidden px-1 py-0.5"
                            style={{
                              top,
                              height,
                              width: `calc(${width}% - 2px)`,
                              insetInlineStart: `${lane * width}%`,
                              marginInlineStart: 1
                            }}
                            title={`${event.title} · ${fmtTime(event.start)}–${fmtTime(event.end)}`}
                          >
                            <div className="text-[8px] text-blue-50/90 font-mono truncate">{fmtTime(event.start)}</div>
                            <div className="text-[10px] font-bold text-white truncate leading-tight">{event.title}</div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 mt-2">
            תצוגת שבוע מיום ראשון עד שבת · לחיצה על ראש יום פותחת את התצוגה היומית שלו.
          </p>
        </div>
      ) : (
        <div className="p-3">
          <div className="grid grid-cols-7 gap-1 mb-1">
            {monthDays.slice(0, 7).map(d => (
              <div key={d.toISOString()} className="text-center text-[10px] font-bold text-slate-500 py-1">
                {weekdayShort(d)}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {monthDays.map(d => {
              const key = toDateInput(d);
              const inMonth = d.getMonth() === date.getMonth();
              const cellIsToday = key === toDateInput(now);
              const list = eventsByDay.get(key) || [];
              const shown = list.slice(0, 3);
              const hidden = list.length - shown.length;
              return (
                <div
                  key={key}
                  onClick={() => openDay(d)}
                  className={`min-h-[88px] rounded-lg border p-1 cursor-pointer transition-colors ${
                    cellIsToday
                      ? 'border-blue-500/60 bg-blue-500/10'
                      : inMonth
                        ? 'border-slate-800 bg-slate-950/40 hover:border-blue-500/40 hover:bg-slate-800/50'
                        : 'border-slate-900 bg-slate-950/10 hover:bg-slate-900/40'
                  }`}
                  title={`פתח את ${dayTitle(d)}`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-[11px] font-bold font-mono ${
                      cellIsToday ? 'text-blue-300' : inMonth ? 'text-slate-200' : 'text-slate-600'
                    }`}>
                      {d.getDate()}
                    </span>
                    {cellIsToday && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                  </div>
                  <div className="mt-0.5 space-y-0.5">
                    {shown.map(ev => (
                      <div
                        key={ev.id}
                        className={`truncate rounded px-1 py-0.5 text-[9px] font-semibold border ${
                          ev.allDay
                            ? 'bg-indigo-500/20 border-indigo-500/30 text-indigo-100'
                            : 'bg-blue-500/20 border-blue-500/30 text-blue-100'
                        }`}
                        title={`${ev.title}${ev.allDay ? '' : ` · ${fmtTime(ev.start)}`}`}
                      >
                        {!ev.allDay && <span className="font-mono text-blue-200/80">{fmtTime(ev.start)} </span>}
                        {ev.title}
                      </div>
                    ))}
                    {hidden > 0 && (
                      <div className="text-[9px] text-slate-500 font-semibold">+{hidden} נוספים</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="text-[10px] text-slate-500 mt-2">
            תצוגת חודש · לחיצה על יום פותחת את התצוגה היומית שלו עם כל האירועים ופרטי הפגישות.
          </p>
        </div>
      )}
    </div>
  );
};
