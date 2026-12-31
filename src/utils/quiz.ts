import {
  MultipleChoiceDirection,
  QuizCountOption,
  RandomQuizMode,
  VocabItem,
  VocabStatusFilter,
  VocabTypeFilter,
} from '../types/vocab';
import { isDueForReview } from './date';

export interface QuizChoice {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface QuizQuestion {
  item: VocabItem;
  direction: 'ko_to_en' | 'en_to_ko';
  choices: QuizChoice[];
}

/**
 * Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function shuffleArray<T>(list: readonly T[]): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function filterQuizPool(
  items: VocabItem[],
  statusFilter: VocabStatusFilter,
  typeFilter: VocabTypeFilter
): VocabItem[] {
  return items.filter((item) => {
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    if (statusFilter === 'due' && !isDueForReview(item.nextReviewDate)) return false;
    if (statusFilter === 'mastered' && item.interval < 14) return false;
    if (
      statusFilter === 'learning' &&
      (isDueForReview(item.nextReviewDate) || item.interval >= 14)
    ) {
      return false;
    }
    return true;
  });
}

function getChoiceText(item: VocabItem, direction: 'ko_to_en' | 'en_to_ko'): string {
  return direction === 'ko_to_en' ? item.expression.trim() : item.meaning.trim();
}

export function generateMultipleChoices(
  target: VocabItem,
  allItems: VocabItem[],
  direction: 'ko_to_en' | 'en_to_ko',
  maxChoices = 4
): QuizChoice[] {
  const correctText = getChoiceText(target, direction);
  const seenTexts = new Set<string>([correctText.toLowerCase()]);

  const others = allItems.filter((it) => it.id !== target.id);
  const sameType = shuffleArray(others.filter((it) => it.type === target.type));
  const diffType = shuffleArray(others.filter((it) => it.type !== target.type));
  const candidates = [...sameType, ...diffType];

  const distractors: QuizChoice[] = [];
  for (const candidate of candidates) {
    if (distractors.length >= maxChoices - 1) break;
    const text = getChoiceText(candidate, direction);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seenTexts.has(key)) continue;
    seenTexts.add(key);
    distractors.push({
      id: candidate.id,
      text,
      isCorrect: false,
    });
  }

  const allChoices: QuizChoice[] = [
    {
      id: target.id,
      text: correctText,
      isCorrect: true,
    },
    ...distractors,
  ];

  return shuffleArray(allChoices);
}

export function buildQuizQuestions(
  pool: VocabItem[],
  allItems: VocabItem[],
  options: {
    count: QuizCountOption;
    mode: RandomQuizMode;
    direction: MultipleChoiceDirection;
  }
): QuizQuestion[] {
  const shuffled = shuffleArray(pool);
  const limit = options.count === 'all' ? shuffled.length : Math.min(options.count, shuffled.length);
  const selected = shuffled.slice(0, limit);

  return selected.map((item) => {
    const resolvedDirection: 'ko_to_en' | 'en_to_ko' =
      options.direction === 'mixed'
        ? Math.random() < 0.5
          ? 'ko_to_en'
          : 'en_to_ko'
        : options.direction;

    const choices =
      options.mode === 'multiple_choice'
        ? generateMultipleChoices(item, allItems, resolvedDirection, 4)
        : [];

    return {
      item,
      direction: resolvedDirection,
      choices,
    };
  });
}
