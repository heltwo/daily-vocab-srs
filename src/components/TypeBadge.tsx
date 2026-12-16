import { VOCAB_TYPE_LABELS, VocabItem, VocabType } from '../types/vocab';
import { isDueForReview } from '../utils/date';

const TYPE_STYLES: Record<VocabType, string> = {
  word: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70',
  phrasal_verb:
    'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800/70',
  idiom_phrase:
    'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/70',
};

export function TypeBadge({ type }: { type: VocabType }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TYPE_STYLES[type]}`}
    >
      {VOCAB_TYPE_LABELS[type]}
    </span>
  );
}

export function StatusBadge({ item }: { item: VocabItem }) {
  const due = isDueForReview(item.nextReviewDate);
  const mastered = item.interval >= 14;

  if (due) {
    return (
      <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800/70">
        복습 필요
      </span>
    );
  }

  if (mastered) {
    return (
      <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700 ring-1 ring-inset ring-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-800/70">
        마스터
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800/70">
      학습 중
    </span>
  );
}
