import { Client, ProductItem } from '../types';

export interface EyalReportData {
  generatedAt: string;
  totalClients: number;
  statusBreakdown: Record<string, number>;
  attentionCount: number;
  urgentClients: {
    id: string;
    name: string;
    company: string;
    status: string;
    note: string;
  }[];
  recentKeyNotes: {
    clientId: string;
    clientName: string;
    company: string;
    status: string;
    noteText: string;
    category: 'סודיות ואבטחה' | 'אינטגרציה ובאפי' | 'פגישות עם אייל' | 'דמו והדרכות' | 'מעקב כללי';
  }[];
  criticalBugs: {
    id: string;
    title: string;
    module: string;
    priority: string;
    status: string;
    executiveSummary: string;
  }[];
  keyRoadmapFeatures: {
    id: string;
    title: string;
    module: string;
    priority: string;
    status: string;
    executiveSummary: string;
  }[];
}

/**
 * Generates an executive, highly readable and concise report tailored specifically for Eyal
 * covering Client Activity, Significant Notes, and Waiting Features & Fixes.
 */
export const generateEyalExecutiveReport = (
  clients: Client[],
  products: ProductItem[],
  reportDate: string = new Date().toLocaleDateString('he-IL', { year: 'numeric', month: '2-digit', day: '2-digit' })
): { markdown: string; data: EyalReportData } => {
  // 1. Client Statistics
  const totalClients = clients.length;
  const statusBreakdown: Record<string, number> = {};
  clients.forEach(c => {
    const s = c.status || 'ללא סטטוס';
    statusBreakdown[s] = (statusBreakdown[s] || 0) + 1;
  });

  const attentionClients = clients.filter(c => c.requiresAttention || String(c.priority) === '1');
  const attentionCount = attentionClients.length;

  const urgentClients = attentionClients.slice(0, 8).map(c => ({
    id: c.id,
    name: c.name,
    company: c.company || '—',
    status: c.status || '—',
    note: c.lastNote ? c.lastNote.split('\n---\n')[0].trim() : 'אין הערה מתועדת'
  }));

  // 2. Extract Key Significant Notes
  const rawNotes: {
    clientId: string;
    clientName: string;
    company: string;
    status: string;
    noteText: string;
    category: 'סודיות ואבטחה' | 'אינטגרציה ובאפי' | 'פגישות עם אייל' | 'דמו והדרכות' | 'מעקב כללי';
  }[] = [];

  clients.forEach(c => {
    if (!c.lastNote) return;
    const topNote = c.lastNote.split('\n---\n')[0].trim();
    const noteLower = topNote.toLowerCase();

    let category: 'סודיות ואבטחה' | 'אינטגרציה ובאפי' | 'פגישות עם אייל' | 'דמו והדרכות' | 'מעקב כללי' = 'מעקב כללי';
    if (noteLower.includes('אייל') || c.lastNote.toLowerCase().includes('אייל')) {
      category = 'פגישות עם אייל';
    } else if (noteLower.includes('סודיות') || noteLower.includes('אבטחה') || noteLower.includes('nda')) {
      category = 'סודיות ואבטחה';
    } else if (noteLower.includes('באפי') || noteLower.includes('bafi') || noteLower.includes('מיילים')) {
      category = 'אינטגרציה ובאפי';
    } else if (noteLower.includes('דמו') || noteLower.includes('הדרכה') || noteLower.includes('פגישה')) {
      category = 'דמו והדרכות';
    }

    if (
      category !== 'מעקב כללי' ||
      c.status === 'Meeting Scheduled' ||
      c.status === 'Adoption Monitoring'
    ) {
      rawNotes.push({
        clientId: c.id,
        clientName: c.name,
        company: c.company || '—',
        status: c.status || '—',
        noteText: topNote,
        category
      });
    }
  });

  // Sort notes: Eyal first, then Security, then Bafi, then Demo
  const categoryOrder: Record<string, number> = {
    'פגישות עם אייל': 1,
    'סודיות ואבטחה': 2,
    'אינטגרציה ובאפי': 3,
    'דמו והדרכות': 4,
    'מעקב כללי': 5
  };
  rawNotes.sort((a, b) => categoryOrder[a.category] - categoryOrder[b.category]);
  const recentKeyNotes = rawNotes.slice(0, 10);

  // 3. Waiting Bugs (High & Critical)
  const openBugs = products.filter(
    p => (p.category === 'bug' || p.type === 'Bug') && p.status !== 'Done'
  );

  const criticalBugs = openBugs.slice(0, 6).map(b => {
    let summary = b.description;
    if (b.id === 'FX-005') {
      summary = 'סשן באפי מתנתק בכל משיכת מסמך ומאלץ לוגין מחדש. יוצר צוואר בקבוק יומיומי ללקוחות בתפעול שוטף.';
    } else if (b.id === 'FX-010') {
      summary = 'במשיכת מסמכים מבאפי נשלפים קבצים מהתיקייה הכללית במקום מתיקיית התביעה הספציפית. זוהה בזמן אמת עם רנדה (17.11).';
    } else if (b.id === 'FX-002') {
      summary = 'פתיחת תביעה איטית בצורה חריגה. דורש העברת חישובים לתהליכי רקע (Async) כדי למנוע קיפאון במסך הסוכן.';
    } else if (b.id === 'FX-001') {
      summary = 'בתביעות מול הכשרה ביטוח שמאי לא מקבל דרישת אומדן ראשונית אוטומטית. מאלץ שליחה ומעקב ידני.';
    } else if (b.id === 'FX-004') {
      summary = 'מיילים נכנסים לא משויכים אוטומטית לתכתובות וטפסים לא מנותבים לחוצצים המתאימים בתיק.';
    } else if (b.id === 'FX-009') {
      summary = 'העלאת קבצים גדולים שנתקעת גורמת לאובדן נתוני תביעה שטרם נשמרו. דורש מנגנון טיוטה אוטומטי.';
    }

    return {
      id: b.id,
      title: b.title,
      module: b.module || 'כללי',
      priority: b.priority || 'Medium',
      status: b.status || 'Open',
      executiveSummary: summary
    };
  });

  // 4. Waiting Roadmap Features (Strategic)
  const openRoadmap = products.filter(
    p => (p.category === 'roadmap' || p.type === 'Feature') && p.status !== 'Done'
  );

  const keyRoadmapFeatures = openRoadmap.slice(0, 6).map(r => {
    let summary = r.description;
    if (r.id === 'RM-004') {
      summary = 'שמירת טיוטה בכל שלב בתביעת סוכן (גם עם שדות חלקיים) למניעת תסכול ואובדן הקלדה.';
    } else if (r.id === 'RM-006') {
      summary = 'חישוב תביעת טוטאל-לוס לפי שווי מחירון פחות שרידים ולא לפי עלות נזק, לקבלת סכום פיצוי מדויק מול המבטחת.';
    } else if (r.id === 'RM-007') {
      summary = 'הוספת סוג תביעה "דיווח נזק בלבד (טופס 68)" ללא שדות חובה של שמאי/מוסך לנזק שנגרם ע"י מבוטח החברה.';
    } else if (r.id === 'RM-008') {
      summary = 'הודעה לפוליסה בלבד (פגיעה בצד ג\' ללא נזק עצמי) ללא חובת הזנת שמאי או מוסך מתקן.';
    } else if (r.id === 'RM-005') {
      summary = 'מודל שותפים וניהול כפול (Dual Admin / Partner User) לשקיפות מלאה ושליטה משותפת של שני מנהלים.';
    } else if (r.id === 'RM-001') {
      summary = 'הוספת רכיבי "עוגמת נפש" ו"ריבית הצמדה" בסכומי תביעה – מיועד ישירות למשרדי עורכי דין.';
    }

    return {
      id: r.id,
      title: r.title,
      module: r.module || 'כללי',
      priority: r.priority || 'Medium',
      status: r.status || 'Backlog',
      executiveSummary: summary
    };
  });

  const data: EyalReportData = {
    generatedAt: reportDate,
    totalClients,
    statusBreakdown,
    attentionCount,
    urgentClients,
    recentKeyNotes,
    criticalBugs,
    keyRoadmapFeatures
  };

  // Build the Markdown String
  const markdown = `# 📊 דוח מנהלים תקופתי לאייל – ClaimAI Control Center
**תאריך הפקה:** ${reportDate}  
**תדירות דיווח:** תלת-יומי (כל 3 ימים)  
**נמען:** אייל (מנכ"ל ומנהל מערכת) | **עורך:** אביב אשכנזי  

---

## 📌 1. תמונת מצב לקוחות ופעילות CRM
* **סה"כ לקוחות מנוהלים במערכת:** \`${totalClients.toLocaleString()}\` לקוחות.
* **לקוחות הדורשים התייחסות דחופה (Requires Attention):** \`${attentionCount}\` לקוחות.
* **פילוח סטטוסים מרכזיים:**
  * **Meeting Scheduled (נקבעה פגישה/דמו):** \`${statusBreakdown['Meeting Scheduled'] || 0}\`
  * **Adoption Monitoring (מעקב הטמעה ושימוש פעיל):** \`${(statusBreakdown['Adoption Monitoring'] || 0) + (statusBreakdown['5. Adoption Monitoring'] || 0)}\`
  * **1'st Lead (לידים בשלבי מגע ראשוני):** \`${statusBreakdown["1'st Lead"] || 0}\`
  * **ליד ראשוני מהמאנדיי:** \`${statusBreakdown['ליד ראשוני מהמאנדיי'] || 0}\`
  * **Follow-Up (במעקב רציף):** \`${(statusBreakdown['Follow-Up'] || 0) + (statusBreakdown["1'st Follow-Up"] || 0)}\`

### 🚨 לקוחות בולטים על שולחן הטיפול הדחוף:
| מזהה | שם לקוח | חברה / סוכנות | סטטוס | תמצית מגע אחרון |
| :--- | :--- | :--- | :--- | :--- |
${urgentClients.map(c => `| **${c.id}** | ${c.name} | ${c.company} | \`${c.status}\` | ${c.note} |`).join('\n')}

---

## 📝 2. הערות מפתח שנכתבו לאחרונה ותובנות מהשטח
הערות נבחרות המייצגות נקודות הכרעה עסקיות, דרישות לקוח ומפגשים ישירים:

${recentKeyNotes.map(n => `### 🔹 ${n.clientName} (${n.company}) – \`${n.status}\` [${n.category}]
* **תוכן ההערה:** ${n.noteText}
* **משמעות עסקית:** ${
    n.category === 'פגישות עם אייל'
      ? 'מעקב אישי של אייל – חיוני לוודא שביעות רצון וקצב אימוץ המערכת.'
      : n.category === 'סודיות ואבטחה'
      ? 'חסם סגירה רגולטורי – דורש שליחת הסכם סודיות (NDA) מיידי לחתימה.'
      : n.category === 'אינטגרציה ובאפי'
      ? 'תנאי סף תפעולי של הלקוח – שילוב ישיר עם באפי יפתח את פוטנציאל ההטמעה.'
      : 'תהליך מכירה פעיל – לוודא תיאום שיחת דמו והדגמת יכולות.'
  }`).join('\n\n')}

---

## 🛠️ 3. באגים ופיצ'רים שמחכים לפיתוח (מוסבר, נהיר ומתומצת)

### 🔴 באגים קריטיים ובעדיפות גבוהה שממתינים לפתרון (Fixes & Bugs):
${criticalBugs.map(b => `* **[${b.id}] ${b.title}** (\`${b.module}\` | עדיפות: **${b.priority}**)
  * **הסבר תמציתי:** ${b.executiveSummary}`).join('\n')}

### 🚀 פיצ'רים מרכזיים במפת המוצר הממתינים לפיתוח (Product Roadmap):
${keyRoadmapFeatures.map(r => `* **[${r.id}] ${r.title}** (\`${r.module}\` | עדיפות: **${r.priority}**)
  * **תועלת מנהלים:** ${r.executiveSummary}`).join('\n')}

---

> 💡 **הערת מערכת:** דוח זה מופק ומסונכרן אוטומטית מתוך נתוני ה-CRM, גיליון Google Sheets המשויך, ומסד הנתונים של ClaimAI Control Center בכל 3 ימים.
`;

  return { markdown, data };
};
