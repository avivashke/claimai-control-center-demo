import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, CalendarDays, ExternalLink, MapPin, Video, Volume2, VolumeX, X } from 'lucide-react';
import { CalendarEvent, isCalendarConfigured, listCalendarEvents } from '../../services/googleCalendarService';

/**
 * התראת פגישות חיה: קוראת את יומן Google של החשבון המחובר (דרך בוט ה-Apps Script
 * או ה-Calendar API), ואם פגישה מתחילה בעשר הדקות הקרובות — מציגה כרטיס בולט
 * עם ספירה לאחור וצליל, בכל מסך במערכת.
 */

const ALERT_MINUTES = 10;        // כמה דקות לפני הפגישה קופצת ההתראה
const IN_PROGRESS_MINUTES = 30;  // פגישה שהתחילה עד לפני חצי שעה עדיין מוצגת כ"בעיצומה"
const POLL_MS = 90_000;
const DISMISS_KEY = 'claimai_meeting_alert_dismissed';
const MUTE_KEY = 'claimai_meeting_alert_muted';

const pad = (n: number) => String(n).padStart(2, '0');
const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const eventKey = (ev: CalendarEvent) => `${ev.id}|${ev.start.toISOString()}`;

const calendarDayUrl = (d: Date) =>
  `https://calendar.google.com/calendar/r/day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;

const readDismissed = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const pruneDismissed = (map: Record<string, string>): Record<string, string> => {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const next: Record<string, string> = {};
  Object.entries(map).forEach(([key, end]) => {
    const endMs = new Date(end).getTime();
    if (Number.isFinite(endMs) && endMs > cutoff) next[key] = end;
  });
  return next;
};

const playChime = (double = false) => {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx: AudioContext = new Ctx();
    const offsets = double ? [0, 0.22, 0.44, 0.66] : [0, 0.22];
    offsets.forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = i % 2 === 0 ? 880 : 1174;
      const at = ctx.currentTime + offset;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.22);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1400);
  } catch {
    /* דפדפן חסם אודיו — ההתראה הוויזואלית עדיין מוצגת */
  }
};

interface MeetingAlertProps {
  onOpenCalendar?: () => void;
}

export const MeetingAlert: React.FC<MeetingAlertProps> = ({ onOpenCalendar }) => {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [dismissed, setDismissed] = useState<Record<string, string>>(() => pruneDismissed(readDismissed()));
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const failuresRef = useRef(0);
  const lastFailureRef = useRef(0);
  const chimedRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    if (!isCalendarConfigured() || document.hidden) return;
    // אחרי שלושה כשלונות רצופים — לא ממשיכים להציק לבוט כל דקה וחצי
    if (failuresRef.current >= 3 && Date.now() - lastFailureRef.current < 5 * 60_000) return;
    try {
      const list = await listCalendarEvents(
        new Date(Date.now() - IN_PROGRESS_MINUTES * 60_000),
        new Date(Date.now() + (ALERT_MINUTES + 2) * 60_000),
        { silent: true }
      );
      failuresRef.current = 0;
      setEvents(list.filter(ev => !ev.allDay));
    } catch (err) {
      failuresRef.current += 1;
      lastFailureRef.current = Date.now();
      console.debug('Meeting alert: calendar poll skipped', err);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    const onWake = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [refresh]);

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  const due = useMemo(() => {
    const nowMs = now.getTime();
    const windowEnd = nowMs + ALERT_MINUTES * 60_000;
    return events
      .filter(ev => ev.end.getTime() > nowMs)
      .filter(ev => ev.start.getTime() <= windowEnd)
      .filter(ev => !dismissed[eventKey(ev)])
      .sort((a, b) => a.start.getTime() - b.start.getTime());
  }, [events, now, dismissed]);

  const primary = due[0];
  const primaryKey = primary ? eventKey(primary) : '';
  const isLive = primary ? primary.start.getTime() <= now.getTime() : false;
  const chimeKey = primary ? `${primaryKey}|${isLive ? 'live' : 'soon'}` : '';

  useEffect(() => {
    if (!chimeKey || muted) return;
    if (chimedRef.current.has(chimeKey)) return;
    chimedRef.current.add(chimeKey);
    playChime(isLive);
  }, [chimeKey, isLive, muted]);

  const dismissAll = () => {
    const next = pruneDismissed(readDismissed());
    due.forEach(ev => {
      next[eventKey(ev)] = ev.end.toISOString();
    });
    try {
      localStorage.setItem(DISMISS_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
    setDismissed(next);
  };

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    try {
      localStorage.setItem(MUTE_KEY, next ? '1' : '0');
    } catch {
      /* ignore quota errors */
    }
  };

  if (!primary) return null;

  const startsInMs = primary.start.getTime() - now.getTime();
  const secondsLeft = Math.max(0, Math.ceil(startsInMs / 1000));
  const countdown = `${pad(Math.floor(secondsLeft / 60))}:${pad(secondsLeft % 60)}`;
  const minutesLeft = Math.ceil(secondsLeft / 60);
  const headline = isLive
    ? 'הפגישה התחילה עכשיו'
    : minutesLeft <= 1
      ? 'הפגישה מתחילה בעוד פחות מדקה'
      : `הפגישה מתחילה בעוד ${minutesLeft} דקות`;
  const others = due.slice(1);

  return (
    <div className="fixed inset-x-0 top-0 z-[80] flex justify-center px-3 pt-3 pointer-events-none">
      <div
        role="alert"
        className="meeting-alert-in pointer-events-auto w-full max-w-3xl overflow-hidden rounded-2xl border-2 border-[#f0b429] bg-[#3d1c10] shadow-2xl shadow-black/70 bg-gradient-to-l from-[#431f10] via-[#5b2c12] to-[#431f10]"
        dir="rtl"
      >
        <div className="flex items-start gap-3 p-4">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#f0b429] text-[#3a1d05] shadow-lg ${
              isLive ? '' : 'animate-pulse'
            }`}
          >
            <AlarmClock className="h-6 w-6" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#f0b429] px-2 py-0.5 text-[11px] font-black text-[#3a1d05]">
                {headline}
              </span>
              {!isLive && (
                <span className="rounded-full border border-[#f0b429]/60 px-2 py-0.5 text-[11px] font-black text-[#ffe2ac]">
                  {countdown}
                </span>
              )}
              <span className="font-mono text-[12px] font-bold text-[#ffe2ac]" dir="ltr">
                {fmtTime(primary.start)}–{fmtTime(primary.end)}
              </span>
              {primary.attendees.length > 0 && (
                <span className="text-[11px] text-[#f4d3a8]/90">{primary.attendees.length} משתתפים</span>
              )}
            </div>

            <h2 className="mt-1 truncate text-xl font-black text-[#fff6e8] sm:text-2xl">{primary.title}</h2>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#f4d3a8]/90">
              {primary.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {primary.location}
                </span>
              )}
              {primary.meetLink && (
                <span className="inline-flex items-center gap-1">
                  <Video className="h-3.5 w-3.5" />
                  פגישה מקוונת
                </span>
              )}
              {isLive && <span>מסתיימת ב־{fmtTime(primary.end)}</span>}
            </div>

            {others.length > 0 && (
              <div className="mt-2 text-[11px] leading-relaxed text-[#f4d3a8]/85">
                ועוד {others.length} פגישות בקרוב:{' '}
                {others.map(ev => `${fmtTime(ev.start)} ${ev.title}`).join(' · ')}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={dismissAll}
            title="סגור את ההתראה"
            className="shrink-0 rounded-lg p-1 text-[#f4d3a8]/80 transition-colors hover:bg-[#f0b429]/20 hover:text-[#fff6e8]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
          {primary.meetLink && (
            <a
              href={primary.meetLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#f0b429] px-3 py-1.5 text-xs font-black text-[#3a1d05] transition-colors hover:bg-[#ffc84d]"
            >
              <Video className="h-3.5 w-3.5" />
              הצטרף לפגישה
            </a>
          )}
          <a
            href={primary.htmlLink || calendarDayUrl(primary.start)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#f0b429]/60 bg-[#3d1c10]/70 px-3 py-1.5 text-xs font-bold text-[#ffe2ac] transition-colors hover:bg-[#f0b429]/15"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            פתח ב-Google Calendar
          </a>
          {onOpenCalendar && (
            <button
              type="button"
              onClick={() => {
                dismissAll();
                onOpenCalendar();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#f0b429]/60 bg-[#3d1c10]/70 px-3 py-1.5 text-xs font-bold text-[#ffe2ac] transition-colors hover:bg-[#f0b429]/15"
            >
              <CalendarDays className="h-3.5 w-3.5" />
              היום שלי
            </button>
          )}
          <button
            type="button"
            onClick={toggleMuted}
            title={muted ? 'הפעל צליל התראה' : 'השתק צליל התראה'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#f0b429]/30 px-2 py-1.5 text-[11px] font-semibold text-[#f4d3a8]/80 transition-colors hover:bg-[#f0b429]/15"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            {muted ? 'צליל כבוי' : 'צליל פועל'}
          </button>
          <button
            type="button"
            onClick={dismissAll}
            className="ms-auto rounded-lg bg-[#f0b429]/15 px-3 py-1.5 text-xs font-black text-[#ffe2ac] transition-colors hover:bg-[#f0b429]/25"
          >
            הבנתי
          </button>
        </div>
      </div>
    </div>
  );
};

export default MeetingAlert;
