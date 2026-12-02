import { getGoogleAccessToken, getGoogleClientId, isGoogleConfigured, setGoogleClientId } from './googleOAuthService';
import {
  createEventViaBridge,
  isGoogleBridgeConfigured,
  listEventsViaBridge,
  GoogleBridgeEvent
} from './googleBridgeService';

export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export { getGoogleClientId, setGoogleClientId, isGoogleConfigured, isGoogleBridgeConfigured };

// מסלול א׳ — בוט Apps Script שרץ בחשבון הגוגל (בלי Google Cloud, בלי Client ID).
// מסלול ב׳ — Calendar API ישירות מהדפדפן עם Client ID.
export const isCalendarConfigured = (): boolean => isGoogleBridgeConfigured() || isGoogleConfigured();

export const getCalendarTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jerusalem';
  } catch {
    return 'Asia/Jerusalem';
  }
};

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  location?: string;
  start: Date;
  end: Date;
  allDay: boolean;
  htmlLink?: string;
  meetLink?: string;
  attendees: string[];
  organizer?: string;
}

export interface CalendarEventInput {
  title: string;
  description?: string;
  location?: string;
  start: string; // local 'YYYY-MM-DDTHH:mm'
  end: string;
  timeZone?: string;
  attendees?: string[];
}

const mapEvent = (raw: any): CalendarEvent => {
  const allDay = !raw?.start?.dateTime;
  const start = allDay
    ? new Date(`${raw?.start?.date || ''}T00:00:00`)
    : new Date(raw?.start?.dateTime);
  const end = allDay
    ? new Date(`${raw?.end?.date || raw?.start?.date || ''}T00:00:00`)
    : new Date(raw?.end?.dateTime || raw?.start?.dateTime);
  return {
    id: String(raw?.id || ''),
    title: raw?.summary || '(ללא כותרת)',
    description: raw?.description || '',
    location: raw?.location || '',
    start,
    end,
    allDay,
    htmlLink: raw?.htmlLink || '',
    meetLink: raw?.hangoutLink || raw?.conferenceData?.entryPoints?.[0]?.uri || '',
    attendees: Array.isArray(raw?.attendees)
      ? raw.attendees.map((a: any) => a?.email).filter(Boolean)
      : [],
    organizer: raw?.organizer?.email || ''
  };
};

const mapBridgeEvent = (raw: GoogleBridgeEvent): CalendarEvent => ({
  id: String(raw?.id || ''),
  title: raw?.title || '(ללא כותרת)',
  description: raw?.description || '',
  location: raw?.location || '',
  start: new Date(raw?.start),
  end: new Date(raw?.end || raw?.start),
  allDay: !!raw?.allDay,
  htmlLink: raw?.htmlLink || '',
  meetLink: raw?.meetLink || '',
  attendees: Array.isArray(raw?.attendees) ? raw.attendees : [],
  organizer: raw?.organizer || ''
});

export const requestCalendarAccess = async (): Promise<void> => {
  // הסקריפט פועל בהרשאות של חשבון הגוגל עצמו — אין צורך באישור בדפדפן
  if (isGoogleBridgeConfigured()) return;
  await getGoogleAccessToken(CALENDAR_SCOPE);
};

export const listCalendarEvents = async (
  timeMin: Date,
  timeMax: Date,
  options: { silent?: boolean } = {}
): Promise<CalendarEvent[]> => {
  if (isGoogleBridgeConfigured()) {
    try {
      const bridged = await listEventsViaBridge(timeMin, timeMax);
      return bridged.map(mapBridgeEvent);
    } catch (bridgeErr) {
      if (!isGoogleConfigured()) throw bridgeErr;
      console.warn('Apps Script calendar read failed, falling back to Calendar API:', bridgeErr);
    }
  }

  const token = await getGoogleAccessToken(CALENDAR_SCOPE, options);
  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250'
  });
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message || `Google Calendar החזיר שגיאה (${res.status})`);
  }
  return (data?.items || []).map(mapEvent);
};

export const listCalendarEventsForDay = async (
  day: Date,
  options: { silent?: boolean } = {}
): Promise<CalendarEvent[]> => {
  const start = new Date(day);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return listCalendarEvents(start, end, options);
};

const localDateTime = (value: string): string => {
  const withSeconds = value.length === 16 ? `${value}:00` : value;
  return withSeconds;
};

export const createCalendarEvent = async (
  input: CalendarEventInput
): Promise<CalendarEvent> => {
  if (isGoogleBridgeConfigured()) {
    try {
      const created = await createEventViaBridge({
        title: input.title,
        description: input.description,
        location: input.location,
        start: localDateTime(input.start),
        end: localDateTime(input.end),
        attendees: input.attendees
      });
      return mapBridgeEvent(created);
    } catch (bridgeErr) {
      if (!isGoogleConfigured()) throw bridgeErr;
      console.warn('Apps Script calendar write failed, falling back to Calendar API:', bridgeErr);
    }
  }

  const token = await getGoogleAccessToken(CALENDAR_SCOPE);
  const timeZone = input.timeZone || getCalendarTimeZone();
  const attendees = (input.attendees || [])
    .map(email => email.trim())
    .filter(email => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    .map(email => ({ email }));

  const body: Record<string, any> = {
    summary: input.title,
    description: input.description || '',
    location: input.location || '',
    start: { dateTime: localDateTime(input.start), timeZone },
    end: { dateTime: localDateTime(input.end), timeZone },
    reminders: { useDefault: true }
  };
  if (attendees.length > 0) body.attendees = attendees;

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message || `יצירת האירוע נכשלה (${res.status})`);
  }
  return mapEvent(data);
};

export const buildGoogleCalendarTemplateUrl = (
  title: string,
  details: string,
  start: Date,
  end: Date,
  location = ''
): string => {
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    details,
    dates: `${fmt(start)}/${fmt(end)}`
  });
  if (location) params.set('location', location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
};
