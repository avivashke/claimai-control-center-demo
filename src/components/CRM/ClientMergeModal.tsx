import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  GitMerge,
  Link2,
  Loader2,
  Search,
  X
} from 'lucide-react';
import { Client, ClientContact } from '../../types';

const STATUS_ORDER = [
  "1'st Lead",
  "1'st Follow-Up",
  "Meeting Scheduled",
  "Important",
  "Urgent",
  "Follow-Up",
  "Adoption Monitoring",
  "All-Good",
  "Irrelevant"
];

const LEAD_STAGES = ["1'st Lead", "1'st Follow-Up"];

const isBlank = (value: unknown): boolean => {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return !value.trim();
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value as object).length === 0;
  return false;
};

const nowStamp = () => {
  const d = new Date();
  const dateStr = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${dateStr} | ${timeStr}`;
};

const pushNote = (existing: string | undefined, chunk: string) =>
  existing && existing.trim() ? `${chunk}\n---\n${existing}` : chunk;

const mergeNoteTexts = (primary?: string, secondary?: string): { text: string; added: number } => {
  const chunks: string[] = [];
  const seen = new Set<string>();
  const add = (raw?: string) => {
    (raw || '').split('\n---\n').forEach(part => {
      const trimmed = part.trim();
      if (!trimmed) return;
      const key = trimmed.replace(/\s+/g, ' ');
      if (seen.has(key)) return;
      seen.add(key);
      chunks.push(trimmed);
    });
  };
  add(primary);
  const primaryCount = chunks.length;
  add(secondary);
  return { text: chunks.join('\n---\n'), added: chunks.length - primaryCount };
};

const contactKey = (contact: ClientContact): string => {
  const digits = (contact.phone || '').replace(/\D/g, '');
  if (digits) return `p:${digits}`;
  const email = (contact.email || '').trim().toLowerCase();
  if (email) return `e:${email}`;
  return `n:${(contact.name || '').trim().toLowerCase()}|${(contact.role || '').trim().toLowerCase()}`;
};

const mergeContacts = (primary?: ClientContact[], secondary?: ClientContact[]) => {
  const result: ClientContact[] = [];
  const seen = new Set<string>();
  [...(primary || []), ...(secondary || [])].forEach(contact => {
    if (!contact) return;
    const key = contactKey(contact);
    if (!key.replace(/^[pen]:/, '')) return;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(contact);
  });
  return result;
};

const laterDate = (a?: string, b?: string): string | undefined => {
  if (!a) return b;
  if (!b) return a;
  const at = Date.parse(a);
  const bt = Date.parse(b);
  if (Number.isNaN(at)) return b;
  if (Number.isNaN(bt)) return a;
  return at >= bt ? a : b;
};

const earlierDate = (a?: string, b?: string): string | undefined => {
  if (!a) return b;
  if (!b) return a;
  const at = Date.parse(a);
  const bt = Date.parse(b);
  if (Number.isNaN(at)) return b;
  if (Number.isNaN(bt)) return a;
  return at <= bt ? a : b;
};

// השדות שמשלימים מהכרטיס המשני כשריקים בכרטיס שנשאר
const FILLABLE_FIELDS: { key: keyof Client; label: string }[] = [
  { key: 'company', label: 'חברה / משרד' },
  { key: 'businessType', label: 'סוג עסק' },
  { key: 'phone', label: 'טלפון' },
  { key: 'officePhone', label: 'טלפון משרד' },
  { key: 'email', label: 'אימייל' },
  { key: 'teamContacts', label: 'אנשי קשר בצוות' },
  { key: 'itContact', label: 'איש קשר IT' },
  { key: 'location', label: 'מיקום' },
  { key: 'source', label: 'מקור ליד' },
  { key: 'contactType', label: 'סוג קשר' },
  { key: 'monthlyClaims', label: 'תביעות בחודש' },
  { key: 'nextFollowUpDate', label: 'מעקב הבא' },
  { key: 'assignedTo', label: 'אחראי' },
  { key: 'group', label: 'קבוצה' },
  { key: 'temperature', label: 'טמפרטורה' },
  { key: 'priority', label: 'עדיפות' },
  { key: 'subStatus', label: 'תת-סטטוס' },
  { key: 'generalNotes', label: 'הערות כלליות' }
];

export interface MergePlan {
  record: Client;
  filledFields: string[];
  notesAdded: number;
  contactsAdded: number;
  statusChanged: boolean;
}

export const buildMergePlan = (primary: Client, secondary: Client, authorName: string): MergePlan => {
  const record: Client = { ...primary };
  const filledFields: string[] = [];

  FILLABLE_FIELDS.forEach(({ key, label }) => {
    const target = record[key] as unknown;
    const source = secondary[key] as unknown;
    if (isBlank(target) && !isBlank(source)) {
      (record as any)[key] = source;
      filledFields.push(label);
    }
  });

  record.createdDate = earlierDate(primary.createdDate, secondary.createdDate);
  record.lastContactDate = laterDate(primary.lastContactDate, secondary.lastContactDate);
  if (!record.statusSince) record.statusSince = secondary.statusSince;
  record.requiresAttention = !!primary.requiresAttention || !!secondary.requiresAttention;

  let statusChanged = false;
  const primaryRank = STATUS_ORDER.indexOf(primary.status);
  const secondaryRank = STATUS_ORDER.indexOf(secondary.status);
  const primaryIsLead = LEAD_STAGES.includes(primary.status) || isBlank(primary.status);
  if (
    primaryIsLead &&
    secondary.status &&
    secondary.status !== 'Irrelevant' &&
    secondaryRank > primaryRank
  ) {
    record.status = secondary.status;
    record.statusSince = secondary.statusSince || record.statusSince;
    statusChanged = true;
  }

  const notes = mergeNoteTexts(primary.lastNote, secondary.lastNote);
  const contacts = mergeContacts(primary.contacts, secondary.contacts);
  const customFields = { ...(secondary.customFields || {}), ...(primary.customFields || {}) };
  const linked = Array.from(new Set([
    ...(primary.linkedClientIds || []),
    ...(secondary.linkedClientIds || []),
    secondary.id
  ])).filter(id => id !== record.id);

  const summary = filledFields.length > 0
    ? `הושלמו ${filledFields.length} שדות חסרים: ${filledFields.join(', ')}`
    : 'לא היו שדות חסרים להשלמה';
  const note = `${nowStamp()} | 👤 ${authorName} | 🔀 מוזג עם כרטיס ${secondary.name || secondary.id} [${secondary.id}] — ${summary}`;

  return {
    record: {
      ...record,
      contacts,
      customFields,
      linkedClientIds: linked,
      lastNote: pushNote(notes.text || undefined, note),
      updatedDate: new Date().toISOString().slice(0, 10),
      updatedBy: authorName
    },
    filledFields,
    notesAdded: notes.added,
    contactsAdded: Math.max(0, contacts.length - (primary.contacts || []).length),
    statusChanged
  };
};

export const buildLinkPlan = (a: Client, b: Client, authorName: string) => {
  const linkIds = (self: Client, other: Client) => {
    const first = a.linkedClientIds || [];
    const second = b.linkedClientIds || [];
    return Array.from(new Set([...(self.linkedClientIds || []), ...first, ...second, other.id]))
      .filter(id => id !== self.id);
  };
  const today = new Date().toISOString().slice(0, 10);
  const noteFor = (other: Client) =>
    `${nowStamp()} | 👤 ${authorName} | 🔗 קושר לכרטיס ${other.name || other.id} [${other.id}]`;

  const aRecord: Client = {
    ...a,
    linkedClientIds: linkIds(a, b),
    lastNote: pushNote(a.lastNote, noteFor(b)),
    updatedDate: today,
    updatedBy: authorName
  };
  const bRecord: Client = {
    ...b,
    linkedClientIds: linkIds(b, a),
    lastNote: pushNote(b.lastNote, noteFor(a)),
    updatedDate: today,
    updatedBy: authorName
  };
  return { aRecord, bRecord };
};

interface ClientMergeModalProps {
  client: Client;
  allClients: Client[];
  authorName: string;
  onSaveClient: (client: Client) => Promise<void> | void;
  onDeleteClient?: (clientId: string) => Promise<void> | void;
  onOpenClient?: (client: Client) => void;
  onClose: () => void;
}

type Mode = 'merge' | 'link';

const clientLabel = (client: Client) =>
  `${client.name || 'ללא שם'}${client.company ? ` · ${client.company}` : ''}`;

const matchesQuery = (client: Client, query: string) => {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [client.name, client.company, client.phone, client.email, client.id]
    .filter(Boolean)
    .some(value => String(value).toLowerCase().includes(q));
};

const normalizeText = (value?: string): string =>
  (value || '')
    .toLowerCase()
    .replace(/[\u0591-\u05c7]/g, '')
    .replace(/["'`׳״.,;:!?()[\]{}\-_/\\|+*&^%$#@~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const digitsTail = (value?: string): string => {
  const digits = (value || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
};

const emailKey = (value?: string): string => (value || '').trim().toLowerCase();

const FREE_MAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'walla.co.il',
  'walla.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'msn.com',
  'yandex.com'
]);

const emailDomain = (value?: string): string => {
  const email = emailKey(value);
  const at = email.lastIndexOf('@');
  if (at < 0) return '';
  const domain = email.slice(at + 1);
  return domain.length > 3 && !FREE_MAIL_DOMAINS.has(domain) ? domain : '';
};

const textTokens = (value: string): string[] =>
  normalizeText(value).split(' ').filter(token => token.length >= 3);

/** שמות/חברות שנשמעים כמו אותו דבר: זהים, מכילים זה את זה או חולקים רוב המילים. */
const namesLookAlike = (a: string, b: string): boolean => {
  if (!a || !b || a === b) return false;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return true;
  const aTokens = textTokens(a);
  const bTokens = textTokens(b);
  if (aTokens.length === 0 || bTokens.length === 0) return false;
  const shared = aTokens.filter(token => bTokens.includes(token));
  if (shared.length === 0) return false;
  const ratio = shared.length / Math.max(aTokens.length, bTokens.length);
  return ratio >= 0.5;
};

/** מזהים של אנשי קשר: טלפון, אימייל ושם — מתוך אנשי הקשר ובלוקי הקשר החופשיים. */
const contactSignals = (client: Client): string[] => {
  const signals: string[] = [];
  (client.contacts || []).forEach(contact => {
    if (!contact) return;
    const phone = digitsTail(contact.phone);
    if (phone) signals.push(`p:${phone}`);
    const email = emailKey(contact.email);
    if (email) signals.push(`e:${email}`);
    const name = normalizeText(contact.name);
    if (name) signals.push(`n:${name}`);
  });
  [client.teamContacts, client.itContact].forEach(text => {
    if (!text) return;
    (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) || []).forEach(email => signals.push(`e:${emailKey(email)}`));
    (text.match(/(?:\+?\d[\d\-\s()]{6,}\d)/g) || []).forEach(phone => {
      const key = digitsTail(phone);
      if (key) signals.push(`p:${key}`);
    });
  });
  return signals;
};

export interface MergeSuggestion {
  client: Client;
  overlaps: string[];
  score: number;
}

/** כל הכרטיסים שיש להם שדה או מידע חופף עם הכרטיס הנוכחי, מהחזק לחלש. */
export const findMergeSuggestions = (client: Client, allClients: Client[], limit = 8): MergeSuggestion[] => {
  const selfName = normalizeText(client.name);
  const selfCompany = normalizeText(client.company);
  const selfLocation = normalizeText(client.location);
  const selfPhones = new Set([digitsTail(client.phone), digitsTail(client.officePhone)].filter(Boolean));
  const selfEmail = emailKey(client.email);
  const selfDomain = emailDomain(client.email);
  const selfSignals = new Set(contactSignals(client));

  const suggestions: MergeSuggestion[] = [];
  allClients.forEach(other => {
    if (!other || other.id === client.id) return;
    const overlaps: string[] = [];
    let score = 0;

    const phones = [digitsTail(other.phone), digitsTail(other.officePhone)].filter(Boolean);
    if (phones.some(phone => selfPhones.has(phone))) {
      overlaps.push('טלפון זהה');
      score += 5;
    }

    const otherEmail = emailKey(other.email);
    if (otherEmail && otherEmail === selfEmail) {
      overlaps.push('אימייל זהה');
      score += 4;
    } else {
      const otherDomain = emailDomain(other.email);
      if (otherDomain && selfDomain && otherDomain === selfDomain) {
        overlaps.push('דומיין חברה זהה');
        score += 2;
      }
    }

    const otherName = normalizeText(other.name);
    if (selfName && otherName === selfName) {
      overlaps.push('שם זהה');
      score += 5;
    } else if (namesLookAlike(selfName, otherName)) {
      overlaps.push('שם דומה');
      score += 3;
    }

    const otherCompany = normalizeText(other.company);
    if (selfCompany && otherCompany === selfCompany) {
      overlaps.push('חברה זהה');
      score += 4;
    } else if (namesLookAlike(selfCompany, otherCompany)) {
      overlaps.push('חברה דומה');
      score += 2;
    }

    const otherLocation = normalizeText(other.location);
    if (selfLocation && otherLocation === selfLocation) {
      overlaps.push('מיקום זהה');
      score += 1;
    }

    const sharedSignals = contactSignals(other).filter(signal => selfSignals.has(signal));
    if (sharedSignals.some(signal => !signal.startsWith('n:'))) {
      overlaps.push('איש קשר משותף');
      score += 3;
    } else if (sharedSignals.length > 0) {
      overlaps.push('שם איש קשר משותף');
      score += 1;
    }

    if (score > 0) {
      suggestions.push({ client: other, overlaps: Array.from(new Set(overlaps)), score });
    }
  });

  return suggestions
    .sort((a, b) => b.score - a.score || (a.client.name || '').localeCompare(b.client.name || '', 'he'))
    .slice(0, limit);
};

export const ClientMergeModal: React.FC<ClientMergeModalProps> = ({
  client,
  allClients,
  authorName,
  onSaveClient,
  onDeleteClient,
  onOpenClient,
  onClose
}) => {
  const [mode, setMode] = useState<Mode>('merge');
  const [query, setQuery] = useState('');
  const [targetId, setTargetId] = useState<string>('');
  const [keepCurrent, setKeepCurrent] = useState(true);
  const [removeSecondary, setRemoveSecondary] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState('');
  const [doneMessage, setDoneMessage] = useState('');

  const candidates = useMemo(
    () => allClients
      .filter(c => c.id !== client.id)
      .filter(c => matchesQuery(c, query)),
    [allClients, client.id, query]
  );

  const suggestions = useMemo(
    () => findMergeSuggestions(client, candidates, 8),
    [client, candidates]
  );

  const suggestedIds = useMemo(
    () => new Set(suggestions.map(s => s.client.id)),
    [suggestions]
  );

  const otherCandidates = useMemo(
    () => candidates
      .filter(c => !suggestedIds.has(c.id))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'))
      .slice(0, 60),
    [candidates, suggestedIds]
  );

  const renderCandidate = (c: Client, overlaps: string[] = []) => {
    const isLinked = (client.linkedClientIds || []).includes(c.id);
    return (
      <button
        key={c.id}
        type="button"
        onClick={() => setTargetId(c.id === targetId ? '' : c.id)}
        className={`w-full text-right px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
          targetId === c.id ? 'bg-cyan-500/15' : 'hover:bg-slate-800/70'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white truncate">{c.name || 'ללא שם'}</div>
          <div className="text-[10px] text-slate-400 truncate">
            {c.company || 'אין חברה'} · {c.phone || 'אין טלפון'} · {c.email || 'אין אימייל'}
          </div>
          {overlaps.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-1">
              {overlaps.map(label => (
                <span
                  key={label}
                  className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[9px] font-bold"
                >
                  {label}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isLinked && (
            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-500/30">
              מקושר
            </span>
          )}
          <span className="font-mono text-[10px] text-slate-500">{c.id}</span>
        </div>
      </button>
    );
  };

  const target = useMemo(
    () => allClients.find(c => c.id === targetId) || null,
    [allClients, targetId]
  );

  const primary = target ? (keepCurrent ? client : target) : client;
  const secondary = target ? (keepCurrent ? target : client) : null;

  const plan = useMemo(
    () => (target && mode === 'merge' ? buildMergePlan(primary, secondary as Client, authorName) : null),
    [target, mode, primary, secondary, authorName]
  );

  const apply = async () => {
    if (!target || !secondary) return;
    setIsWorking(true);
    setError('');
    let openRecord: Client | null = null;
    try {
      if (mode === 'link') {
        const { aRecord, bRecord } = buildLinkPlan(client, target, authorName);
        await onSaveClient(aRecord);
        await onSaveClient(bRecord);
        openRecord = aRecord;
        setDoneMessage(`הכרטיסים קושרו: ${clientLabel(client)} ↔ ${clientLabel(target)}`);
      } else {
        const merged = buildMergePlan(primary, secondary, authorName).record;
        await onSaveClient(merged);
        openRecord = merged;
        if (removeSecondary && onDeleteClient) {
          await onDeleteClient(secondary.id);
        } else {
          await onSaveClient({
            ...secondary,
            linkedClientIds: Array.from(new Set([...(secondary.linkedClientIds || []), merged.id]))
              .filter(id => id !== secondary.id),
            lastNote: pushNote(
              secondary.lastNote,
              `${nowStamp()} | 👤 ${authorName} | 🔗 מוזג לתוך כרטיס ${merged.name || merged.id} [${merged.id}]`
            ),
            updatedDate: new Date().toISOString().slice(0, 10),
            updatedBy: authorName
          });
        }
        setDoneMessage(
          `המיזוג הושלם אל ${clientLabel(merged)}${removeSecondary ? ` · הכרטיס ${clientLabel(secondary)} הוסר` : ''}`
        );
      }
      if (openRecord) onOpenClient?.(openRecord);
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center justify-center shrink-0">
              <GitMerge className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">מיזוג או קישור כרטיס לקוח</h2>
              <p className="text-[11px] text-slate-400 mt-0.5">{clientLabel(client)} · {client.id}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {doneMessage ? (
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 space-y-2">
              <div className="flex items-center gap-2 text-emerald-300 text-sm font-bold">
                <CheckCircle2 className="w-5 h-5" />
                <span>בוצע</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{doneMessage}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                סגור
              </button>
            </div>
          ) : (
            <>
              {/* Mode */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('merge')}
                  className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                    mode === 'merge'
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-white'
                      : 'bg-slate-800/50 border-slate-700 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <GitMerge className="w-4 h-4 text-cyan-300" />
                    <span>מיזוג חכם</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                    איחוד לשני הכרטיסים לאחד: פרטים חסרים מושלמים, הערות ואנשי קשר מתמזגים.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('link')}
                  className={`p-3 rounded-xl border text-right transition-colors cursor-pointer ${
                    mode === 'link'
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-white'
                      : 'bg-slate-800/50 border-slate-700 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Link2 className="w-4 h-4 text-cyan-300" />
                    <span>קישור בלבד</span>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 leading-relaxed">
                    שני הכרטיסים נשארים נפרדים, פשוט מסומנים כקשורים ומצביעים זה על זה.
                  </p>
                </button>
              </div>

              {/* Target picker */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-400">
                  {mode === 'merge' ? 'בחר את הכרטיס למזוג איתו' : 'בחר את הכרטיס לקישור'}
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="חפש לפי שם, חברה, טלפון או מזהה..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg py-2 pr-8 pl-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-800 divide-y divide-slate-800">
                  {candidates.length === 0 ? (
                    <p className="p-4 text-center text-[11px] text-slate-500">לא נמצאו כרטיסים מתאימים</p>
                  ) : (
                    <>
                      {suggestions.length > 0 && (
                        <div className="px-3 py-1.5 bg-amber-500/10 text-[10px] font-bold text-amber-300 sticky top-0 z-10 backdrop-blur-sm border-b border-amber-500/20">
                          ✨ הצעות מיזוג ({suggestions.length}) — כרטיסים עם שדות ומידע חופפים
                        </div>
                      )}
                      {suggestions.map(s => renderCandidate(s.client, s.overlaps))}
                      {otherCandidates.length > 0 && (
                        <div className="px-3 py-1.5 bg-slate-900/95 text-[10px] font-bold text-slate-400 sticky top-0 z-10 backdrop-blur-sm">
                          שאר הלקוחות ({otherCandidates.length})
                        </div>
                      )}
                      {otherCandidates.map(c => renderCandidate(c))}
                    </>
                  )}
                </div>
              </div>

              {/* Merge options / preview */}
              {target && mode === 'merge' && plan && (
                <div className="space-y-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-400">איזה כרטיס יישאר</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setKeepCurrent(true)}
                        className={`px-2.5 py-2 rounded-lg border text-right text-[11px] transition-colors cursor-pointer ${
                          keepCurrent ? 'bg-cyan-500/15 border-cyan-500/50 text-white' : 'bg-slate-800/50 border-slate-700 text-slate-300'
                        }`}
                      >
                        <div className="font-bold truncate">הכרטיס הנוכחי ({client.id})</div>
                        <div className="text-[10px] text-slate-400 truncate">{clientLabel(client)}</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setKeepCurrent(false)}
                        className={`px-2.5 py-2 rounded-lg border text-right text-[11px] transition-colors cursor-pointer ${
                          !keepCurrent ? 'bg-cyan-500/15 border-cyan-500/50 text-white' : 'bg-slate-800/50 border-slate-700 text-slate-300'
                        }`}
                      >
                        <div className="font-bold truncate">הכרטיס הנבחר ({target.id})</div>
                        <div className="text-[10px] text-slate-400 truncate">{clientLabel(target)}</div>
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-300 space-y-1">
                    <div className="font-bold text-slate-200">מה יקרה במיזוג</div>
                    {plan.filledFields.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {plan.filledFields.map(field => (
                          <span key={field} className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-[10px]">
                            {field}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-slate-500 text-[10px]">לכרטיס שנשאר אין שדות ריקים להשלמה.</p>
                    )}
                    <p className="text-[10px] text-slate-400 pt-1">
                      הערות שיתווספו: {plan.notesAdded} · אנשי קשר שיתווספו: {plan.contactsAdded}
                      {plan.statusChanged ? ` · הסטטוס יתקדם ל-${plan.record.status}` : ''}
                    </p>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={removeSecondary && !!onDeleteClient}
                      disabled={!onDeleteClient}
                      onChange={(e) => setRemoveSecondary(e.target.checked)}
                      className="accent-cyan-600 w-3.5 h-3.5"
                    />
                    <span>מחק את הכרטיס המשני ({secondary?.id}) לאחר המיזוג</span>
                  </label>
                  {!onDeleteClient && (
                    <p className="text-[10px] text-amber-300/90">
                      אין הרשאת מחיקה — הכרטיס המשני יישאר ויסומן כמשויך לכרטיס המאוחד.
                    </p>
                  )}
                </div>
              )}

              {target && mode === 'link' && (
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-300 leading-relaxed">
                  הקישור יוסיף הערת פעילות לשני הכרטיסים ויציג כל אחד מהם בתוך השני. אין איחוד נתונים ואין מחיקה.
                </div>
              )}

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-500/40 text-[11px] text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </>
          )}
        </div>

        {!doneMessage && (
          <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              ביטול
            </button>
            <button
              type="button"
              onClick={apply}
              disabled={!target || isWorking}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-cyan-600/30 transition-all cursor-pointer"
            >
              {isWorking ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === 'merge' ? <GitMerge className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              <span>{isWorking ? 'מבצע...' : mode === 'merge' ? 'בצע מיזוג' : 'קשר כרטיסים'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
