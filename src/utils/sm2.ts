import { ReviewRating, VocabItem } from '../types/vocab';
import { addDaysToDate, getTodayDateString } from './date';

export interface SM2Result {
  interval: number;
  repetition: number;
  easeFactor: number;
  nextReviewDate: string;
}

/**
 * SM-2 Spaced Repetition calculation tailored to 4 rating levels:
 * 1 (Again): re-review today (interval = 0, repetition = 0)
 * 2 (Hard): 1 day later (interval = 1)
 * 3 (Good): first review 1 day, second review 3 days, then interval * easeFactor
 * 4 (Easy): Good interval + bonus days and higher ease factor
 */
export function calculateSM2(
  item: Pick<VocabItem, 'interval' | 'repetition' | 'easeFactor'>,
  rating: ReviewRating,
  today: string = getTodayDateString()
): SM2Result {
  let { interval, repetition, easeFactor } = item;
  const currentEF = Number.isFinite(easeFactor) && easeFactor >= 1.3 ? easeFactor : 2.5;

  switch (rating) {
    case 1: {
      // Again: reset streak and review again today
      interval = 0;
      repetition = 0;
      easeFactor = Math.max(1.3, Number((currentEF - 0.2).toFixed(2)));
      return {
        interval,
        repetition,
        easeFactor,
        nextReviewDate: today,
      };
    }

    case 2: {
      // Hard: schedule for tomorrow, slightly reduce ease factor
      interval = 1;
      repetition = Math.max(1, repetition);
      easeFactor = Math.max(1.3, Number((currentEF - 0.15).toFixed(2)));
      return {
        interval,
        repetition,
        easeFactor,
        nextReviewDate: addDaysToDate(today, interval),
      };
    }

    case 3: {
      // Good: 1 day -> 3 days -> interval * EF
      if (repetition === 0) {
        interval = 1;
      } else if (repetition === 1) {
        interval = 3;
      } else {
        interval = Math.max(interval + 1, Math.round(interval * currentEF));
      }
      repetition += 1;
      easeFactor = Number(currentEF.toFixed(2));
      return {
        interval,
        repetition,
        easeFactor,
        nextReviewDate: addDaysToDate(today, interval),
      };
    }

    case 4: {
      // Easy: Good interval + bonus days, boost ease factor
      const nextEF = Number((currentEF + 0.15).toFixed(2));
      if (repetition === 0) {
        interval = 4;
      } else if (repetition === 1) {
        interval = 6;
      } else {
        const goodInterval = Math.max(interval + 1, Math.round(interval * currentEF));
        const bonus = Math.max(2, Math.round(goodInterval * 0.3));
        interval = goodInterval + bonus;
      }
      repetition += 1;
      easeFactor = nextEF;
      return {
        interval,
        repetition,
        easeFactor,
        nextReviewDate: addDaysToDate(today, interval),
      };
    }
  }
}

export function formatIntervalLabel(interval: number): string {
  if (interval <= 0) return '오늘 재복습';
  if (interval === 1) return '1일 뒤';
  return `${interval}일 뒤`;
}
