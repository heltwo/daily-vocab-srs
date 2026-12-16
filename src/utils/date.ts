/**
 * Returns today's date in local timezone as YYYY-MM-DD.
 */
export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds a number of days to a YYYY-MM-DD date string and returns YYYY-MM-DD.
 */
export function addDaysToDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  const nextYear = date.getFullYear();
  const nextMonth = String(date.getMonth() + 1).padStart(2, '0');
  const nextDay = String(date.getDate()).padStart(2, '0');
  return `${nextYear}-${nextMonth}-${nextDay}`;
}

/**
 * Calculates day difference (target - base) in calendar days.
 */
export function diffInDays(baseDateStr: string, targetDateStr: string): number {
  const [by, bm, bd] = baseDateStr.split('-').map(Number);
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  const base = Date.UTC(by, bm - 1, bd);
  const target = Date.UTC(ty, tm - 1, td);
  return Math.round((target - base) / (1000 * 60 * 60 * 24));
}

export function isDueForReview(
  nextReviewDate: string,
  today: string = getTodayDateString()
): boolean {
  return nextReviewDate <= today;
}

export function formatRelativeReviewDate(
  nextReviewDate: string,
  today: string = getTodayDateString()
): string {
  const diff = diffInDays(today, nextReviewDate);
  if (diff < 0) return `${Math.abs(diff)}일 지남`;
  if (diff === 0) return '오늘 복습';
  if (diff === 1) return '내일';
  return `${diff}일 뒤`;
}
