/**
 * חזרה לשורה שממנה נפתח כרטיס הלקוח.
 * כשכרטיס נסגר הטבלה עלולה להישאר בגלילה אחרת לגמרי, והלקוח שעבדנו עליו
 * נעלם מהעיניים. לכן כל טבלה זוכרת את השורה שנלחצה, וכשהכרטיס נסגר היא
 * מגלגלת אליה את הטבלה ומהבהבת עליה פעמיים.
 */
export const CLIENT_CARD_CLOSED_EVENT = 'claimai:client-card-closed';

export const notifyClientCardClosed = (clientId: string | null): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CLIENT_CARD_CLOSED_EVENT, { detail: { clientId } }));
};

/** השורה (<tr>) שממנה נלחץ הכרטיס */
export const rowFromClick = (target: EventTarget | null): HTMLTableRowElement | null => {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return null;
  return element.closest('tr') as HTMLTableRowElement | null;
};

/** חיפוש השורה לפי מזהה, אם אלמנט השורה נבנה מחדש בזמן שהכרטיס היה פתוח */
export const findTableRow = (
  attribute: 'clientRow' | 'customRow',
  value: string
): HTMLTableRowElement | null => {
  if (!value) return null;
  const rows = Array.from(
    document.querySelectorAll<HTMLTableRowElement>('tr[data-client-row], tr[data-custom-row]')
  );
  return rows.find(row => row.dataset[attribute] === value) || null;
};

const findScrollParent = (element: HTMLElement): HTMLElement | null => {
  let parent = element.parentElement;
  while (parent) {
    const style = window.getComputedStyle(parent);
    if (
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      parent.scrollHeight > parent.clientHeight + 4
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
};

const FLASH_CLASS = 'claimai-row-flash';

export const revealTableRow = (row: HTMLTableRowElement | null): void => {
  if (!row || !row.isConnected) return;

  const scroller = findScrollParent(row);
  if (scroller) {
    const rowRect = row.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const target = scroller.scrollTop + (rowRect.top - scrollerRect.top) - 12;
    scroller.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  } else {
    row.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // מפעיל את האנימציה מחדש גם אם הרצה ממש לפני כן
  row.classList.remove(FLASH_CLASS);
  void row.offsetWidth;
  row.classList.add(FLASH_CLASS);
  window.setTimeout(() => row.classList.remove(FLASH_CLASS), 1500);
};
