export type VocabType = 'word' | 'phrasal_verb' | 'idiom_phrase';

export interface VocabExample {
  en: string;
  ko: string;
}

export interface VocabItem {
  id: string;
  type: VocabType;
  expression: string;
  meaning: string;
  nuance: string;
  examples: VocabExample[];
  quizSentence: string;
  createdAt: string; // ISO date string
  interval: number; // days until next review, initial 0
  repetition: number; // consecutive correct count, initial 0
  easeFactor: number; // SM-2 ease factor, initial 2.5
  nextReviewDate: string; // YYYY-MM-DD, initial today
}

export const DEFAULT_VOCAB_TYPE: VocabType = 'idiom_phrase';

export type NewVocabInput = Pick<
  VocabItem,
  'expression' | 'meaning' | 'nuance' | 'examples' | 'quizSentence'
> & {
  type?: VocabType;
};

export type ReviewRating = 1 | 2 | 3 | 4;

export type ReviewMode = 'flashcard' | 'typing';

export type RandomQuizMode = 'multiple_choice' | 'typing' | 'flashcard';

export type MultipleChoiceDirection = 'ko_to_en' | 'en_to_ko' | 'mixed';

export type QuizCountOption = 5 | 10 | 20 | 'all';

export type VocabTypeFilter = 'all' | VocabType;

export type AppTab = 'review' | 'quiz' | 'add' | 'library';

export type VocabStatusFilter = 'all' | 'due' | 'learning' | 'mastered';

export interface DailyStats {
  date: string; // YYYY-MM-DD
  reviewedCount: number;
}

export const VOCAB_TYPE_LABELS: Record<VocabType, string> = {
  word: '단어',
  phrasal_verb: '구동사',
  idiom_phrase: '구문·문장',
};
