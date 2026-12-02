/**
 * FreeWebAI - שכבת שיח חופשית ללא מפתח API.
 *
 * הרעיון: כדי שה-Copilot לא יחזיר תשובות גנריות, הוא יודע לדבר עם מודלי שפה
 * חינמיים ופתוחים ברשת (ללא מפתח), לתת להם הודעת הקשר מקדימה (system + preamble)
 * שנבנית מהשאילתה ומהנתונים במערכת, ולקנן (nesting) שתי שכבות של מודלים:
 *   שכבה 1 - ניסוח תשובה על בסיס ההקשר והמידע שנשלף מהרשת.
 *   שכבה 2 - מודל אחר שמחדד ומאמת את התשובה (chained refinement).
 */

export interface FreeWebSource {
  title: string;
  snippet: string;
  url: string;
  source: string;
}

export interface FreeWebAnswer {
  text: string;
  sources: FreeWebSource[];
  model: string;
  nested: boolean;
}

export interface FreeWebHistoryEntry {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

const STORAGE_FREE_AI_ENABLED = 'claimai_free_web_ai';
const REQUEST_TIMEOUT_MS = 22000;
const REFERERRER = 'claimai-control-center';

export const isFreeWebAIEnabled = (): boolean => {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(STORAGE_FREE_AI_ENABLED) !== 'false';
};

export const setFreeWebAIEnabled = (enabled: boolean): void => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_FREE_AI_ENABLED, enabled ? 'true' : 'false');
};

const fetchWithTimeout = async (url: string, init: RequestInit = {}, ms: number = REQUEST_TIMEOUT_MS): Promise<Response> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const stripHtml = (value: string): string =>
  String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * שולף מידע אמיתי מהרשת (ויקיפדיה + DuckDuckGo) כדי לתת למודל הקשר קונקרטי
 * ולא לנחש. שתי הקריאות חינמיות, ללא מפתח, ופתוחות ל-CORS.
 */
export const gatherWebContext = async (query: string): Promise<FreeWebSource[]> => {
  const q = (query || '').trim();
  if (q.length < 3) return [];

  const sources: FreeWebSource[] = [];

  const wikiPromise = (async () => {
    const url = `https://he.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=3&format=json&origin=*`;
    const res = await fetchWithTimeout(url, {}, 6000);
    if (!res.ok) return [];
    const data = await res.json();
    const items: any[] = data?.query?.search || [];
    return items.map(item => ({
      title: stripHtml(item.title || ''),
      snippet: stripHtml(item.snippet || ''),
      url: `https://he.wikipedia.org/wiki/${encodeURIComponent(String(item.title || '').replace(/ /g, '_'))}`,
      source: 'ויקיפדיה'
    })).filter(s => s.title && s.snippet);
  })();

  const ddgPromise = (async () => {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetchWithTimeout(url, {}, 6000);
    if (!res.ok) return [];
    const data = await res.json();
    const results: FreeWebSource[] = [];
    if (data?.AbstractText) {
      results.push({
        title: stripHtml(data.Heading || q),
        snippet: stripHtml(data.AbstractText),
        url: data.AbstractURL || `https://www.google.com/search?q=${encodeURIComponent(q)}`,
        source: 'DuckDuckGo'
      });
    }
    const topics: any[] = Array.isArray(data?.RelatedTopics) ? data.RelatedTopics : [];
    topics.slice(0, 4).forEach((topic: any) => {
      if (topic?.Text && topic?.FirstURL) {
        results.push({
          title: stripHtml(topic.Text).slice(0, 80),
          snippet: stripHtml(topic.Text),
          url: topic.FirstURL,
          source: 'DuckDuckGo'
        });
      }
    });
    return results;
  })();

  const settled = await Promise.allSettled([wikiPromise, ddgPromise]);
  settled.forEach(result => {
    if (result.status === 'fulfilled') sources.push(...result.value);
  });

  // דה-דופליקציה עדינה לפי כותרת
  const seen = new Set<string>();
  return sources.filter(s => {
    const key = s.title.toLowerCase().slice(0, 60);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
};

const cleanMarkdownLine = (value: string): string =>
  String(value || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/[`#>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const decodeSearchHref = (href: string): string => {
  const match = href.match(/[?&]uddg=([^&]+)/);
  if (!match) return href;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return href;
  }
};

const normalizeWebText = (value?: string): string =>
  String(value || '')
    .toLowerCase()
    .replace(/["'`׳״.,;:!?()[\]{}\-_/\\|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const GENERIC_WEB_TOKENS = new Set([
  'סוכנות', 'סוכנויות', 'ביטוח', 'ביטוחים', 'חברה', 'קבוצה', 'ניהול', 'שירותי', 'שירות', 'בע', 'בעמ'
]);

const SEARCH_RESULT_HEADING = /^#{1,6}\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/;

/** מפרס רשימת תוצאות חיפוש שמגיעה כ-Markdown (כותרת, קישור ופסקה קצרה). */
const parseSearchResults = (markdown: string, limit: number): FreeWebSource[] => {
  const lines = markdown.split('\n');
  const results: FreeWebSource[] = [];
  let current: { title: string; url: string; snippet: string } | null = null;

  const flush = () => {
    if (!current) return;
    const title = current.title.trim();
    const url = current.url.trim();
    if (title && url && !/duckduckgo\.com/i.test(url)) {
      results.push({ title, url, snippet: current.snippet.slice(0, 320), source: 'חיפוש ברשת' });
    }
    current = null;
  };

  lines.forEach(line => {
    const heading = line.match(SEARCH_RESULT_HEADING);
    if (heading) {
      flush();
      current = {
        title: cleanMarkdownLine(heading[1]),
        url: decodeSearchHref(heading[2]),
        snippet: ''
      };
      return;
    }
    if (!current) return;
    if (/^\s*(#{1,6}\s|---)/.test(line)) return;
    if (current.snippet) return;
    // שורת התיאור מגיעה לעיתים כקישור/תמונה עם טקסט מקוצר; מנקים ומשתמשים בטקסט שנותר.
    const text = cleanMarkdownLine(line);
    if (text.length >= 40) current.snippet = text;
  });
  flush();

  const seen = new Set<string>();
  return results.filter(result => {
    const key = `${result.title.toLowerCase().slice(0, 60)}|${result.url.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, limit);
};

/**
 * חיפוש אינטרנט אמיתי (DuckDuckGo דרך Reader שמאפשר CORS), ללא מפתח API.
 * משמש לאיתור מידע על לקוח/סוכנות שהשם שלהם לא מופיע במערכת.
 */
export const searchWeb = async (query: string, limit = 5, timeoutMs = 9000): Promise<FreeWebSource[]> => {
  const q = (query || '').replace(/\s+/g, ' ').trim();
  if (q.length < 3) return [];
  try {
    const res = await fetchWithTimeout(
      `https://r.jina.ai/https://duckduckgo.com/html/?q=${encodeURIComponent(q)}`,
      { headers: { Accept: 'text/plain' } },
      timeoutMs
    );
    if (!res.ok) return [];
    const markdown = await res.text();
    return parseSearchResults(markdown, limit);
  } catch (err) {
    console.warn('Web search failed:', err);
    return [];
  }
};

/**
 * אוסף מידע מהאינטרנט על לקוח מסוים: קודם החיפוש המדויק (חברה + שם),
 * ואם אין תוצאות — ניסיון נוסף עם שם החברה בלבד.
 */
export const gatherClientWebFindings = async (
  client: { name?: string; company?: string },
  timeoutMs = 9000
): Promise<FreeWebSource[]> => {
  const name = (client.name || '').trim();
  const company = (client.company || '').trim();
  const bareToken = (token: string) =>
    token.length >= 5 && /^[בלמהשכ]/.test(token) ? token.slice(1) : token;
  const distinctiveCompanyToken = normalizeWebText(company)
    .split(' ')
    .filter(token => token.length >= 3 && !GENERIC_WEB_TOKENS.has(token) && !GENERIC_WEB_TOKENS.has(bareToken(token)))
    .sort((a, b) => b.length - a.length)[0];
  const subjectTokens = Array.from(new Set([
    ...normalizeWebText(name).split(' ').filter(token => token.length >= 3),
    ...(distinctiveCompanyToken ? [distinctiveCompanyToken] : [])
  ]));

  // משאירים תוצאות שבאמת מזכירות את שם הלקוח; אם אין כאלה — מחזירים הכל למודל.
  const keepRelevant = (results: FreeWebSource[]): FreeWebSource[] => {
    if (subjectTokens.length === 0) return results;
    const filtered = results.filter(result => {
      const haystack = normalizeWebText(`${result.title} ${result.snippet} ${result.url}`);
      return subjectTokens.some(token => haystack.includes(token));
    });
    return filtered.length > 0 ? filtered : results;
  };

  const queries = Array.from(new Set([
    [company, name].filter(Boolean).join(' '),
    company && !company.includes('ביטוח') ? `${company} ביטוח` : company,
    name
  ].map(value => value.replace(/\s+/g, ' ').trim()).filter(value => value.length >= 3))).slice(0, 2);

  const startedAt = Date.now();
  for (const query of queries) {
    if (Date.now() - startedAt > timeoutMs) break;
    const results = await searchWeb(query, 5, Math.max(2500, timeoutMs - (Date.now() - startedAt)));
    if (results.length > 0) return keepRelevant(results);
  }
  return [];
};

/**
 * Pollinations הוא ספק הצ'אט החופשי היחיד שעובד היום ללא מפתח וללא הרשמה.
 * המודל החופשי הזמין: openai-fast (alias: openai).
 */
const FREE_CHAT_MODEL = 'openai-fast';

interface ProviderResult {
  text: string;
  model: string;
}

const callPollinationsChat = async (
  model: string,
  messages: Array<{ role: string; content: string }>,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<ProviderResult | null> => {
  try {
    const res = await fetchWithTimeout(
      `https://text.pollinations.ai/openai?referrer=${REFERERRER}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.5,
          private: true,
          referrer: REFERERRER
        })
      },
      timeoutMs
    );
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text === 'string' && text.trim().length > 15) {
      return { text: text.trim(), model };
    }
  } catch (err) {
    console.warn(`Free model ${model} failed:`, err);
  }
  return null;
};

const callPollinationsText = async (
  prompt: string,
  system: string,
  model: string
): Promise<ProviderResult | null> => {
  try {
    const trimmed = prompt.slice(0, 5500);
    const url = `https://text.pollinations.ai/${encodeURIComponent(trimmed)}?model=${encodeURIComponent(model)}&system=${encodeURIComponent(system.slice(0, 1200))}&referrer=${REFERERRER}`;
    const res = await fetchWithTimeout(url, {}, 20000);
    if (!res.ok) return null;
    const text = await res.text();
    if (text && text.trim().length > 15 && !text.trim().startsWith('{')) {
      return { text: text.trim(), model };
    }
  } catch (err) {
    console.warn(`Free text model ${model} failed:`, err);
  }
  return null;
};

/**
 * מריץ שרשרת ספקים חינמיים עד שאחד מחזיר תשובה שמישה.
 * כל ספק מקבל את אותה הודעת ההקשר המקדימה.
 */
const runProviderChain = async (
  messages: Array<{ role: string; content: string }>,
  prompt: string,
  system: string
): Promise<ProviderResult | null> => {
  const chatResult = await callPollinationsChat(FREE_CHAT_MODEL, messages);
  if (chatResult) return chatResult;
  // גיבוי: נקודת הקצה הפשוטה (GET) של אותו ספק
  return await callPollinationsText(prompt, system, FREE_CHAT_MODEL);
};

const buildSystemPrompt = (): string =>
  `אתה ה-Copilot השיחתי של ClaimAI Control Center — מערכת ניהול לקוחות, תביעות ובקרת מוצר לסוכנויות ביטוח, מוסכים ושמאים בישראל.
אתה מדבר עברית טבעית, ישירה ומקצועית. אסור לך להשיב תשובות גנריות או תבניותיות ("אני כאן כדי לעזור", "הנה כמה אפשרויות").
ענה תמיד לגופה של השאלה, עם עובדות מההקשר העסקי ומהמידע שנשלף מהרשת, מספרים, שמות לקוחות והמלצה אחת קונקרטית לפעולה.
אם חסר מידע — אמור בדיוק מה חסר ומהיכן כדאי לשלוף אותו. אל תמציא נתונים על לקוחות.
אורך התשובה: עד 6 משפטים או עד 5 שורות, אלא אם התבקש פירוט.`;

/**
 * התשובה השיחתית המרכזית: אוסף הקשר מהרשת, בונה preamble, מפעיל מודל חינמי,
 * ואז "מקנן" מודל שני שמחדד את הטיוטה. מחזיר null אם כל הספקים נכשלו.
 */
export const askFreeWebAI = async (
  query: string,
  businessContext: string,
  history: FreeWebHistoryEntry[] = [],
  webContext?: { query?: string; sources?: FreeWebSource[] }
): Promise<FreeWebAnswer | null> => {
  if (!isFreeWebAIEnabled()) return null;

  const sources = webContext?.sources && webContext.sources.length > 0
    ? webContext.sources
    : webContext?.query
      ? [...await gatherWebContext(webContext.query), ...await searchWeb(webContext.query)]
      : await gatherWebContext(query);
  const sourcesBlock = sources.length > 0
    ? sources.map((s, idx) => `[${idx + 1}] (${s.source}) ${s.title}: ${s.snippet} — ${s.url}`).join('\n')
    : 'לא נמצא מידע חיצוני רלוונטי.';

  const system = buildSystemPrompt();

  // הודעת ההקשר המקדימה — זה מה שהופך את המודל החינמי לשיחתי ולא גנרי
  const preamble = `הקשר עסקי עדכני מהמערכת (הנתונים האמיתיים של אביב):
${businessContext || 'אין נתונים נוספים.'}

מידע שנשלף כרגע מהרשת עבור השאילתה:
${sourcesBlock}

הנחיות: השתמש בהקשר ובמידע שלמעלה; אם המידע מהרשת לא רלוונטי — התעלם ממנו ואל תזכיר אותו.`;

  const messages: Array<{ role: string; content: string }> = [
    { role: 'system', content: system },
    { role: 'system', content: preamble },
    ...history.slice(-6).map(h => ({ role: h.role, content: h.content })),
    { role: 'user', content: query }
  ];

  const startedAt = Date.now();
  const draft = await runProviderChain(messages, `${preamble}\n\nשאלת המשתמש: ${query}`, system);
  if (!draft) return null;

  // Nesting: מודל שני משמש כעורך/מאמת של הטיוטה של המודל הראשון
  let finalText = draft.text;
  let nested = false;
  try {
    const refineMessages = [
      {
        role: 'system',
        content: `אתה עורך תוכן בכיר. קיבלת טיוטת תשובה של עוזר AI בעברית.
החזר תשובה סופית ומדויקת: תקן עובדות לא סבירות, קצר חזרות, שמור על עברית טבעית וטון אנושי, והשאר המלצה מעשית אחת. אם הטיוטה כבר טובה — החזר אותה משופרת קלות. החזר את התשובה עצמה בלבד, בלי הקדמות.`
      },
      { role: 'user', content: `שאלת המשתמש: ${query}\n\nטיוטת התשובה:\n${draft.text}` }
    ];
    // אם התשובה הראשונה כבר לקחה יותר מדי זמן — מדלגים על שכבת העריכה
    if (Date.now() - startedAt < 18000) {
      const refined = await callPollinationsChat(FREE_CHAT_MODEL, refineMessages, 12000);
      if (refined && refined.text.trim().length > 40) {
        finalText = refined.text.trim();
        nested = true;
      }
    }
  } catch (err) {
    console.warn('Free AI nesting refinement skipped:', err);
  }

  // מצרפים מקורות רק אם התשובה באמת נשענת עליהם — אחרת נוצרים קישורים
  // לא רלוונטיים (למשל ערכי ויקיפדיה) על שאלות פנימיות של ה-CRM.
  const cited = sources.filter(source => {
    const title = (source.title || '').trim();
    return (title.length > 3 && finalText.includes(title)) || (!!source.url && finalText.includes(source.url));
  });
  if (cited.length > 0) {
    const links = cited.slice(0, 3).map(s => `• [${s.title}](${s.url})`).join('\n');
    finalText += `\n\nמקורות ברשת:\n${links}`;
  }

  return { text: finalText, sources, model: draft.model, nested };
};
