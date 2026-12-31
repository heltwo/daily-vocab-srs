import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  HelpCircle,
  Keyboard,
  Layers,
  Lightbulb,
  ListChecks,
  PlusCircle,
  RotateCcw,
  Settings2,
  Shuffle,
  Sparkles,
  Trophy,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppTab,
  MultipleChoiceDirection,
  QuizCountOption,
  RandomQuizMode,
  VOCAB_TYPE_LABELS,
  VocabItem,
  VocabStatusFilter,
  VocabTypeFilter,
} from '../types/vocab';
import { isDueForReview } from '../utils/date';
import { compareTypingAnswer, TypingComparisonResult } from '../utils/diff';
import { buildQuizQuestions, filterQuizPool, QuizChoice, QuizQuestion } from '../utils/quiz';
import { isTTSSupported, speakEnglish, stopSpeaking } from '../utils/tts';
import { ExampleList, QuizSentence, TypingFeedbackBox } from './StudyCardParts';
import { StatusBadge, TypeBadge } from './TypeBadge';

interface RandomQuizTabProps {
  items: VocabItem[];
  onNavigate: (tab: AppTab) => void;
  onForceReview: (id: string) => Promise<void>;
  onSeedSamples?: () => Promise<void>;
}

type QuizPhase = 'setup' | 'playing' | 'summary';

interface QuizAnswerRecord {
  question: QuizQuestion;
  isCorrect: boolean;
  userAnswerText?: string;
}

const MODE_OPTIONS: Array<{
  id: RandomQuizMode;
  label: string;
  description: string;
  icon: typeof ListChecks;
}> = [
  {
    id: 'multiple_choice',
    label: '객관식 4지선다',
    description: '4개 보기 중 정답을 빠르게 선택',
    icon: ListChecks,
  },
  {
    id: 'typing',
    label: '빈칸 타이핑',
    description: '예문 빈칸에 영어 표현 직접 입력',
    icon: Keyboard,
  },
  {
    id: 'flashcard',
    label: '플래시카드',
    description: '뜻을 보고 떠올린 뒤 자가 체크',
    icon: Layers,
  },
];

const DIRECTION_OPTIONS: Array<{ id: MultipleChoiceDirection; label: string }> = [
  { id: 'ko_to_en', label: '뜻 → 영어' },
  { id: 'en_to_ko', label: '영어 → 뜻' },
  { id: 'mixed', label: '랜덤 혼합' },
];

const COUNT_OPTIONS: Array<{ value: QuizCountOption; label: string }> = [
  { value: 5, label: '5문제' },
  { value: 10, label: '10문제' },
  { value: 20, label: '20문제' },
  { value: 'all', label: '전체' },
];

const STATUS_OPTIONS: Array<{ id: VocabStatusFilter; label: string }> = [
  { id: 'all', label: '전체 (일정 무관)' },
  { id: 'due', label: '복습 필요' },
  { id: 'learning', label: '학습 중' },
  { id: 'mastered', label: '마스터' },
];

const TYPE_OPTIONS: Array<{ id: VocabTypeFilter; label: string }> = [
  { id: 'all', label: '전체 유형' },
  { id: 'word', label: VOCAB_TYPE_LABELS.word },
  { id: 'phrasal_verb', label: VOCAB_TYPE_LABELS.phrasal_verb },
  { id: 'idiom_phrase', label: VOCAB_TYPE_LABELS.idiom_phrase },
];

export function RandomQuizTab({
  items,
  onNavigate,
  onForceReview,
  onSeedSamples,
}: RandomQuizTabProps) {
  // Setup options
  const [quizMode, setQuizMode] = useState<RandomQuizMode>('multiple_choice');
  const [mcDirection, setMcDirection] = useState<MultipleChoiceDirection>('ko_to_en');
  const [countOption, setCountOption] = useState<QuizCountOption>(10);
  const [statusFilter, setStatusFilter] = useState<VocabStatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<VocabTypeFilter>('all');

  // Session state
  const [phase, setPhase] = useState<QuizPhase>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswerRecord[]>([]);

  // Per-question interaction state
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [typingResult, setTypingResult] = useState<TypingComparisonResult | null>(null);
  const [isFlashcardRevealed, setIsFlashcardRevealed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [speakingText, setSpeakingText] = useState<string | null>(null);

  // Summary screen state
  const [summaryFilter, setSummaryFilter] = useState<'all' | 'wrong'>('all');
  const [forcingIds, setForcingIds] = useState<Record<string, boolean>>({});

  const typingInputRef = useRef<HTMLInputElement>(null);
  const ttsSupported = isTTSSupported();

  const itemById = useMemo(() => {
    const map = new Map<string, VocabItem>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const filteredPool = useMemo(
    () => filterQuizPool(items, statusFilter, typeFilter),
    [items, statusFilter, typeFilter]
  );

  const plannedQuestionCount = useMemo(() => {
    if (countOption === 'all') return filteredPool.length;
    return Math.min(countOption, filteredPool.length);
  }, [countOption, filteredPool.length]);

  const currentQuestion = phase === 'playing' ? questions[currentIndex] ?? null : null;

  const isQuestionAnswered = useMemo(() => {
    if (!currentQuestion) return false;
    if (quizMode === 'multiple_choice') return selectedChoiceId !== null;
    if (quizMode === 'typing') return typingResult !== null;
    return false;
  }, [currentQuestion, quizMode, selectedChoiceId, typingResult]);

  const resetQuestionState = useCallback(() => {
    stopSpeaking();
    setSpeakingText(null);
    setSelectedChoiceId(null);
    setTypedAnswer('');
    setTypingResult(null);
    setIsFlashcardRevealed(false);
    setShowHint(false);
  }, []);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  // Auto-focus typing input when moving to a new typing question
  useEffect(() => {
    if (phase === 'playing' && quizMode === 'typing' && !typingResult && currentQuestion) {
      const timer = window.setTimeout(() => {
        typingInputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [phase, quizMode, typingResult, currentQuestion]);

  const handleSpeak = useCallback((text: string) => {
    if (!text.trim()) return;
    speakEnglish(text, {
      onStart: () => setSpeakingText(text),
      onEnd: () => setSpeakingText((prev) => (prev === text ? null : prev)),
    });
  }, []);

  const startQuizWithPool = useCallback(
    (pool: VocabItem[], countOverride?: QuizCountOption) => {
      if (pool.length === 0) return;
      const built = buildQuizQuestions(pool, items, {
        count: countOverride ?? countOption,
        mode: quizMode,
        direction: mcDirection,
      });
      if (built.length === 0) return;
      resetQuestionState();
      setQuestions(built);
      setCurrentIndex(0);
      setAnswers([]);
      setSummaryFilter('all');
      setPhase('playing');
    },
    [items, countOption, quizMode, mcDirection, resetQuestionState]
  );

  const handleAdvance = useCallback(() => {
    if (!currentQuestion) return;
    resetQuestionState();
    if (currentIndex + 1 >= questions.length) {
      setPhase('summary');
    } else {
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentQuestion, currentIndex, questions.length, resetQuestionState]);

  const handleSelectChoice = useCallback(
    (choice: QuizChoice) => {
      if (!currentQuestion || selectedChoiceId !== null) return;
      setSelectedChoiceId(choice.id);
      setAnswers((prev) => [
        ...prev,
        {
          question: currentQuestion,
          isCorrect: choice.isCorrect,
          userAnswerText: choice.text,
        },
      ]);
    },
    [currentQuestion, selectedChoiceId]
  );

  const handleTypingSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!currentQuestion || typingResult !== null) return;
    const result = compareTypingAnswer(typedAnswer, currentQuestion.item.expression);
    setTypingResult(result);
    setAnswers((prev) => [
      ...prev,
      {
        question: currentQuestion,
        isCorrect: result.isCorrect,
        userAnswerText: result.normalizedInput,
      },
    ]);
    typingInputRef.current?.blur();
  };

  const handleFlashcardGrade = useCallback(
    (isCorrect: boolean) => {
      if (!currentQuestion || !isFlashcardRevealed) return;
      setAnswers((prev) => [
        ...prev,
        {
          question: currentQuestion,
          isCorrect,
        },
      ]);
      handleAdvance();
    },
    [currentQuestion, isFlashcardRevealed, handleAdvance]
  );

  const handleForceReviewClick = useCallback(
    async (id: string) => {
      if (forcingIds[id]) return;
      setForcingIds((prev) => ({ ...prev, [id]: true }));
      try {
        await onForceReview(id);
      } finally {
        setForcingIds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    },
    [forcingIds, onForceReview]
  );

  // Keyboard shortcuts during quiz play
  useEffect(() => {
    if (phase !== 'playing' || !currentQuestion) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTypingField) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // R: speak English expression when visible
      const canSpeakNow =
        (quizMode === 'multiple_choice' &&
          (currentQuestion.direction === 'en_to_ko' || selectedChoiceId !== null)) ||
        (quizMode === 'typing' && typingResult !== null) ||
        (quizMode === 'flashcard' && isFlashcardRevealed);

      if ((e.key === 'r' || e.key === 'R') && canSpeakNow) {
        e.preventDefault();
        handleSpeak(currentQuestion.item.expression);
        return;
      }

      if (quizMode === 'multiple_choice') {
        if (selectedChoiceId === null && ['1', '2', '3', '4'].includes(e.key)) {
          const idx = Number(e.key) - 1;
          const choice = currentQuestion.choices[idx];
          if (choice) {
            e.preventDefault();
            handleSelectChoice(choice);
          }
          return;
        }
        if (selectedChoiceId !== null && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          handleAdvance();
          return;
        }
      }

      if (quizMode === 'typing' && typingResult !== null) {
        if (e.key === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleAdvance();
          return;
        }
      }

      if (quizMode === 'flashcard') {
        if (!isFlashcardRevealed && e.code === 'Space') {
          e.preventDefault();
          setIsFlashcardRevealed(true);
          return;
        }
        if (isFlashcardRevealed) {
          if (e.key === '1') {
            e.preventDefault();
            handleFlashcardGrade(false);
          } else if (e.key === '2') {
            e.preventDefault();
            handleFlashcardGrade(true);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    currentQuestion,
    quizMode,
    selectedChoiceId,
    typingResult,
    isFlashcardRevealed,
    handleSpeak,
    handleSelectChoice,
    handleAdvance,
    handleFlashcardGrade,
  ]);

  // Empty vocabulary library state
  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl py-6 animate-fade-slide">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-12">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <Shuffle className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            무작위 퀴즈를 풀 표현이 아직 없어요!
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            표현을 등록하거나 추천 샘플 5개로 바로 무작위 퀴즈를 시작해 보세요.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => onNavigate('add')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <PlusCircle className="h-4 w-4" />새 표현 추가하기
            </button>
            {onSeedSamples && (
              <button
                type="button"
                onClick={() => void onSeedSamples()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
              >
                <Sparkles className="h-4 w-4" />
                추천 샘플 5개로 시작하기
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // PHASE 1: SETUP SCREEN
  if (phase === 'setup') {
    const needsMoreForMC = quizMode === 'multiple_choice' && items.length < 2;
    const canStart = filteredPool.length > 0 && !needsMoreForMC;

    return (
      <div className="mx-auto max-w-3xl space-y-5 animate-fade-slide">
        {/* Header Card */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/25">
              <Shuffle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                무작위 퀴즈
              </h1>
              <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                난이도별 복습 예정일(SRS)과 상관없이 등록된 표현에서 무작위로 문제를 출제합니다.
                퀴즈 결과는 기존 복습 일정에 영향을 주지 않으며, 틀린 표현만 원할 때 오늘의 복습에
                추가할 수 있습니다.
              </p>
            </div>
          </div>

          <div className="mt-7 space-y-6">
            {/* Quiz Mode Selection */}
            <div>
              <label className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                퀴즈 유형
              </label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {MODE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = quizMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setQuizMode(opt.id)}
                      className={`flex flex-col items-start gap-1.5 rounded-2xl border p-4 text-left transition ${
                        active
                          ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500 dark:border-indigo-400 dark:bg-indigo-950/40 dark:ring-indigo-400'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div
                        className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                        {opt.label}
                      </div>
                      <div className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </div>
                    </button>
                  );
                })}
              </div>
              {needsMoreForMC && (
                <p className="mt-2 text-xs font-medium text-amber-600 dark:text-amber-400">
                  객관식 퀴즈는 최소 2개 이상의 표현이 등록되어 있어야 시작할 수 있습니다. (현재{' '}
                  {items.length}개)
                </p>
              )}
            </div>

            {/* Multiple Choice Direction */}
            {quizMode === 'multiple_choice' && (
              <div>
                <label className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  문제 방향
                </label>
                <div className="flex flex-wrap gap-2">
                  {DIRECTION_OPTIONS.map((opt) => {
                    const active = mcDirection === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMcDirection(opt.id)}
                        className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Question Count */}
            <div>
              <label className="mb-2.5 block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                문제 수
              </label>
              <div className="flex flex-wrap gap-2">
                {COUNT_OPTIONS.map((opt) => {
                  const active = countOption === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setCountOption(opt.value)}
                      className={`rounded-xl border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scope Filters */}
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 sm:grid-cols-2">
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  학습 상태 범위
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STATUS_OPTIONS.map((opt) => {
                    const active = statusFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatusFilter(opt.id)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  표현 유형 범위
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {TYPE_OPTIONS.map((opt) => {
                    const active = typeFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTypeFilter(opt.id)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                            : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Start CTA */}
          <div className="mt-7 flex flex-col items-stretch justify-between gap-4 border-t border-slate-100 pt-6 dark:border-slate-800 sm:flex-row sm:items-center">
            <div className="text-sm text-slate-600 dark:text-slate-400">
              {filteredPool.length > 0 ? (
                <>
                  조건에 맞는 표현{' '}
                  <span className="font-bold text-slate-900 dark:text-white">
                    {filteredPool.length}개
                  </span>{' '}
                  중{' '}
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">
                    {plannedQuestionCount}문제
                  </span>
                  를 무작위 출제합니다.
                </>
              ) : (
                <span className="font-medium text-rose-600 dark:text-rose-400">
                  선택한 필터 조건에 해당하는 표현이 없습니다. 범위를 넓혀 보세요.
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={!canStart}
              onClick={() => startQuizWithPool(filteredPool)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-bold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Shuffle className="h-4 w-4" />
              무작위 퀴즈 시작
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PHASE 3: SUMMARY SCREEN
  if (phase === 'summary') {
    const totalCount = answers.length;
    const correctCount = answers.filter((a) => a.isCorrect).length;
    const wrongRecords = answers.filter((a) => !a.isCorrect);
    const accuracy = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    const displayedRecords = summaryFilter === 'wrong' ? wrongRecords : answers;

    const headline =
      accuracy === 100
        ? '완벽해요! 모든 문제를 맞혔어요!'
        : accuracy >= 70
          ? '훌륭해요! 기억력이 아주 좋네요.'
          : '좋은 연습이었어요! 헷갈린 표현을 다시 확인해 보세요.';

    return (
      <div className="mx-auto max-w-3xl space-y-5 animate-fade-slide">
        {/* Score Summary Hero */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
          <div
            className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${
              accuracy >= 70
                ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                : 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
            }`}
          >
            <Trophy className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {headline}
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            총 <span className="font-bold text-slate-900 dark:text-white">{totalCount}문제</span> 중{' '}
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {correctCount}개 정답
            </span>{' '}
            ·{' '}
            <span className="font-bold text-rose-600 dark:text-rose-400">
              {wrongRecords.length}개 오답
            </span>{' '}
            (정답률{' '}
            <span className="font-bold text-indigo-600 dark:text-indigo-400">{accuracy}%</span>)
          </p>

          <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row sm:flex-wrap">
            {wrongRecords.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  startQuizWithPool(
                    wrongRecords.map((r) => r.question.item),
                    'all'
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
              >
                <RotateCcw className="h-4 w-4" />
                틀린 문제 {wrongRecords.length}개만 다시 풀기
              </button>
            )}
            <button
              type="button"
              disabled={filteredPool.length === 0}
              onClick={() => startQuizWithPool(filteredPool)}
              className={
                wrongRecords.length === 0
                  ? 'inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50'
                  : 'inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950'
              }
            >
              <Shuffle className="h-4 w-4" />새 무작위 퀴즈 풀기
            </button>
            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Settings2 className="h-4 w-4" />
              퀴즈 설정 변경
            </button>
          </div>
        </div>

        {/* Question Breakdown List */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">문제별 결과</h3>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setSummaryFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  summaryFilter === 'all'
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-900 dark:text-indigo-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                전체 ({totalCount})
              </button>
              <button
                type="button"
                onClick={() => setSummaryFilter('wrong')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  summaryFilter === 'wrong'
                    ? 'bg-white text-rose-600 shadow-xs dark:bg-slate-900 dark:text-rose-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                틀린 문제 ({wrongRecords.length})
              </button>
            </div>
          </div>

          {displayedRecords.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              틀린 문제가 없습니다!
            </p>
          ) : (
            <div className="space-y-2.5">
              {displayedRecords.map((rec, idx) => {
                const liveItem = itemById.get(rec.question.item.id) ?? rec.question.item;
                const alreadyDue = isDueForReview(liveItem.nextReviewDate);
                const isForcing = Boolean(forcingIds[liveItem.id]);

                return (
                  <div
                    key={`${liveItem.id}-${idx}`}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 shrink-0">
                        {rec.isCorrect ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                        ) : (
                          <XCircle className="h-5 w-5 text-rose-500" />
                        )}
                      </div>
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-slate-900 dark:text-white">
                            {liveItem.expression}
                          </span>
                          <TypeBadge type={liveItem.type} />
                          <StatusBadge item={liveItem} />
                        </div>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          {liveItem.meaning}
                        </p>
                        {!rec.isCorrect && rec.userAnswerText && (
                          <p className="text-xs text-rose-600 dark:text-rose-400">
                            내 답안: {rec.userAnswerText}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => handleSpeak(liveItem.expression)}
                          title="발음 듣기"
                          aria-label="발음 듣기"
                          className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                            speakingText === liveItem.expression
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-slate-500 ring-1 ring-slate-200 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700 dark:hover:text-indigo-300'
                          }`}
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      )}

                      {alreadyDue ? (
                        <span className="rounded-lg bg-slate-200/70 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                          오늘 복습 예정
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isForcing}
                          onClick={() => void handleForceReviewClick(liveItem.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          오늘 복습에 추가
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // PHASE 2: PLAYING SCREEN
  if (!currentQuestion) return null;

  const currentItem = currentQuestion.item;
  const totalQuestions = questions.length;
  const answeredCount = answers.length;
  const correctSoFar = answers.filter((a) => a.isCorrect).length;
  const wrongSoFar = answeredCount - correctSoFar;
  const progressPercent =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;
  const isLastQuestion = currentIndex + 1 >= totalQuestions;

  const currentModeLabel =
    MODE_OPTIONS.find((m) => m.id === quizMode)?.label ?? '무작위 퀴즈';

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-fade-slide">
      {/* Top Progress Bar Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                무작위 퀴즈
              </h1>
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                {currentModeLabel}
              </span>
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {currentIndex + 1} / {totalQuestions}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              정답{' '}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {correctSoFar}
              </span>{' '}
              · 오답{' '}
              <span className="font-semibold text-rose-600 dark:text-rose-400">{wrongSoFar}</span>{' '}
              · 기존 복습 일정은 변경되지 않습니다
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              resetQuestionState();
              setPhase('setup');
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            퀴즈 종료
          </button>
        </div>

        {/* Progress Bar */}
        <div className="mt-4">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
              style={{ width: `${Math.max(progressPercent, 4)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Quiz Card */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* Card Metadata Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800/80 sm:px-7">
          <div className="flex items-center gap-2">
            <TypeBadge type={currentItem.type} />
            <StatusBadge item={currentItem} />
          </div>
          <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
            연속 {currentItem.repetition}회 · 간격 {currentItem.interval}일
          </span>
        </div>

        {/* MODE 1: MULTIPLE CHOICE */}
        {quizMode === 'multiple_choice' && (
          <div className="space-y-6 p-6 sm:p-8">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {currentQuestion.direction === 'ko_to_en'
                      ? '한국어 뜻에 맞는 영어 표현을 고르세요'
                      : '영어 표현에 맞는 한국어 뜻을 고르세요'}
                  </span>
                  <h2 className="mt-1.5 text-2xl font-bold leading-snug text-slate-900 dark:text-white sm:text-3xl">
                    {currentQuestion.direction === 'ko_to_en'
                      ? currentItem.meaning
                      : currentItem.expression}
                  </h2>
                </div>

                <div className="flex items-center gap-2">
                  {currentQuestion.direction === 'en_to_ko' && ttsSupported && (
                    <button
                      type="button"
                      onClick={() => handleSpeak(currentItem.expression)}
                      title="발음 듣기 (단축키 R)"
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                        speakingText === currentItem.expression
                          ? 'bg-indigo-600 text-white'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950'
                      }`}
                    >
                      <Volume2 className="h-4 w-4" />
                      발음 (R)
                    </button>
                  )}

                  {currentItem.nuance && !isQuestionAnswered && (
                    <button
                      type="button"
                      onClick={() => setShowHint((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <HelpCircle className="h-3.5 w-3.5 text-amber-500" />
                      {showHint ? '힌트 숨기기' : '뉘앙스 힌트'}
                    </button>
                  )}
                </div>
              </div>

              {showHint && !isQuestionAnswered && currentItem.nuance && (
                <div className="rounded-xl bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm animate-fade-slide">
                  {currentItem.nuance}
                </div>
              )}
            </div>

            {/* 4 Choices Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {currentQuestion.choices.map((choice, idx) => {
                const isSelected = selectedChoiceId === choice.id;
                let choiceClass =
                  'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:hover:border-indigo-600 dark:hover:bg-indigo-950/30';

                if (isQuestionAnswered) {
                  if (choice.isCorrect) {
                    choiceClass =
                      'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100';
                  } else if (isSelected && !choice.isCorrect) {
                    choiceClass =
                      'border-rose-400 bg-rose-50 text-rose-900 ring-1 ring-rose-400 dark:border-rose-600 dark:bg-rose-950/50 dark:text-rose-100';
                  } else {
                    choiceClass =
                      'border-slate-200/70 bg-slate-50/50 text-slate-400 opacity-65 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500';
                  }
                }

                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={isQuestionAnswered}
                    onClick={() => handleSelectChoice(choice)}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition active:scale-[0.99] disabled:cursor-default ${choiceClass}`}
                  >
                    <kbd className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 font-mono text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                      {idx + 1}
                    </kbd>
                    <span className="flex-1 text-sm font-semibold leading-snug sm:text-base">
                      {choice.text}
                    </span>
                    {isQuestionAnswered && choice.isCorrect && (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    )}
                    {isQuestionAnswered && isSelected && !choice.isCorrect && (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Post-answer details for Multiple Choice */}
            {isQuestionAnswered && (
              <div className="space-y-4 pt-2 animate-fade-slide">
                <div className="flex flex-col items-start justify-between gap-3 rounded-2xl bg-indigo-50/60 p-4 dark:bg-indigo-950/30 sm:flex-row sm:items-center sm:p-5">
                  <div>
                    <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      정답 표현
                    </div>
                    <div className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white sm:text-xl">
                      {currentItem.expression}
                    </div>
                    <div className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                      {currentItem.meaning}
                    </div>
                  </div>
                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => handleSpeak(currentItem.expression)}
                      title="원어민 발음 듣기 (단축키 R)"
                      className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                        speakingText === currentItem.expression
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white text-indigo-600 shadow-xs ring-1 ring-indigo-200 hover:bg-indigo-50 dark:bg-slate-800 dark:text-indigo-300 dark:ring-indigo-800'
                      }`}
                    >
                      <Volume2 className="h-4 w-4" />
                      발음 듣기 (R)
                    </button>
                  )}
                </div>

                {currentItem.nuance && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/25">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Lightbulb className="h-3.5 w-3.5" />
                      뉘앙스 & 사용 포인트
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {currentItem.nuance}
                    </p>
                  </div>
                )}

                <ExampleList
                  examples={currentItem.examples}
                  ttsSupported={ttsSupported}
                  speakingText={speakingText}
                  onSpeak={handleSpeak}
                />
              </div>
            )}
          </div>
        )}

        {/* MODE 2: TYPING */}
        {quizMode === 'typing' && (
          <div className="space-y-6 p-6 sm:p-8">
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    빈칸에 들어갈 영어 표현을 입력하세요
                  </span>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                    {currentItem.meaning}
                  </h2>
                </div>
                {currentItem.nuance && !typingResult && (
                  <button
                    type="button"
                    onClick={() => setShowHint((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-amber-500" />
                    {showHint ? '힌트 숨기기' : '뉘앙스 힌트'}
                  </button>
                )}
              </div>

              {showHint && !typingResult && currentItem.nuance && (
                <div className="rounded-xl bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm animate-fade-slide">
                  {currentItem.nuance}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 text-base font-medium leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100 sm:text-lg">
                <QuizSentence sentence={currentItem.quizSentence} />
              </div>
            </div>

            {!typingResult ? (
              <form onSubmit={handleTypingSubmit} className="space-y-3">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    ref={typingInputRef}
                    type="text"
                    value={typedAnswer}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder="영어 표현을 입력하고 Enter를 누르세요"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full flex-1 rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                  >
                    정답 확인
                    <kbd className="rounded bg-indigo-500 px-1.5 py-0.5 font-mono text-[11px] text-indigo-100">
                      Enter
                    </kbd>
                  </button>
                </div>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  대소문자와 앞뒤 공백은 자동으로 무시됩니다. 모르겠으면 빈칸으로 Enter를 눌러
                  정답을 확인하세요.
                </p>
              </form>
            ) : (
              <div className="space-y-5 animate-fade-slide">
                <TypingFeedbackBox
                  result={typingResult}
                  expression={currentItem.expression}
                  ttsSupported={ttsSupported}
                  speakingText={speakingText}
                  onSpeak={handleSpeak}
                />

                {currentItem.nuance && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/25">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Lightbulb className="h-3.5 w-3.5" />
                      뉘앙스 & 메모
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {currentItem.nuance}
                    </p>
                  </div>
                )}

                <ExampleList
                  examples={currentItem.examples}
                  ttsSupported={ttsSupported}
                  speakingText={speakingText}
                  onSpeak={handleSpeak}
                />
              </div>
            )}
          </div>
        )}

        {/* MODE 3: FLASHCARD */}
        {quizMode === 'flashcard' && (
          <div className="p-6 sm:p-8">
            {!isFlashcardRevealed ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setIsFlashcardRevealed(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.code === 'Space') {
                    e.preventDefault();
                    setIsFlashcardRevealed(true);
                  }
                }}
                className="group flex min-h-[260px] cursor-pointer flex-col items-center justify-between rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center transition hover:border-indigo-300 hover:bg-indigo-50/30 dark:border-slate-700/80 dark:bg-slate-800/30 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/20 sm:p-8"
              >
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  한국어 뜻을 보고 영어 표현을 떠올려 보세요
                </span>

                <div className="my-6 max-w-xl space-y-4">
                  <p className="text-2xl font-bold leading-snug text-slate-900 dark:text-white sm:text-3xl">
                    {currentItem.meaning}
                  </p>
                  {currentItem.nuance && (
                    <div className="inline-flex items-start gap-2 rounded-xl bg-amber-50/80 px-4 py-3 text-left text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm">
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                      <span>{currentItem.nuance}</span>
                    </div>
                  )}
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-indigo-600 shadow-sm ring-1 ring-slate-200 transition group-hover:ring-indigo-300 dark:bg-slate-800 dark:text-indigo-400 dark:ring-slate-700">
                  <Eye className="h-4 w-4" />
                  클릭하거나{' '}
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-700">
                    Space
                  </kbd>{' '}
                  를 눌러 정답 확인
                </div>
              </div>
            ) : (
              <div className="space-y-6 animate-fade-slide">
                <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-indigo-50/60 p-5 dark:bg-indigo-950/30 sm:flex-row sm:items-center sm:p-6">
                  <div>
                    <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      영어 표현
                    </div>
                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                      {currentItem.expression}
                    </h2>
                    <p className="mt-1.5 text-base font-medium text-slate-700 dark:text-slate-300">
                      {currentItem.meaning}
                    </p>
                  </div>

                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => handleSpeak(currentItem.expression)}
                      title="원어민 발음 듣기 (단축키 R)"
                      className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                        speakingText === currentItem.expression
                          ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                          : 'bg-white text-indigo-600 shadow-sm ring-1 ring-indigo-200 hover:bg-indigo-50 dark:bg-slate-800 dark:text-indigo-300 dark:ring-indigo-800 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Volume2 className="h-4 w-4" />
                      발음 듣기
                      <kbd className="hidden rounded bg-indigo-100/80 px-1.5 py-0.5 font-mono text-[11px] text-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-200 sm:inline">
                        R
                      </kbd>
                    </button>
                  )}
                </div>

                {currentItem.nuance && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/25">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Lightbulb className="h-3.5 w-3.5" />
                      뉘앙스 & 사용 포인트
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {currentItem.nuance}
                    </p>
                  </div>
                )}

                <ExampleList
                  examples={currentItem.examples}
                  ttsSupported={ttsSupported}
                  speakingText={speakingText}
                  onSpeak={handleSpeak}
                />
              </div>
            )}
          </div>
        )}

        {/* Action Footer for Multiple Choice & Typing once answered */}
        {(quizMode === 'multiple_choice' || quizMode === 'typing') && isQuestionAnswered && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/60 sm:px-8 animate-fade-slide">
            <span className="hidden text-xs text-slate-500 dark:text-slate-400 sm:inline">
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                Enter
              </kbd>{' '}
              또는{' '}
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                Space
              </kbd>{' '}
              로 이동
            </span>
            <button
              type="button"
              onClick={handleAdvance}
              className="ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              {isLastQuestion ? '퀴즈 결과 보기' : '다음 문제'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Self-check Footer for Flashcard once revealed */}
        {quizMode === 'flashcard' && isFlashcardRevealed && (
          <div className="border-t border-slate-100 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-900/60 sm:px-8 sm:py-6 animate-fade-slide">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                이 표현을 떠올렸나요? (복습 일정에는 반영되지 않습니다)
              </span>
              <span className="hidden text-xs text-slate-400 dark:text-slate-500 sm:inline">
                키보드 1 · 2 단축키로 빠르게 선택
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleFlashcardGrade(false)}
                className="flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3.5 text-sm font-bold text-rose-700 transition hover:border-rose-300 hover:bg-rose-100 active:scale-[0.99] dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
              >
                <kbd className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold shadow-xs dark:bg-slate-900/70">
                  1
                </kbd>
                <XCircle className="h-4 w-4" />
                몰랐어요 / 헷갈려요
              </button>
              <button
                type="button"
                onClick={() => handleFlashcardGrade(true)}
                className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 text-sm font-bold text-emerald-700 transition hover:border-emerald-300 hover:bg-emerald-100 active:scale-[0.99] dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
              >
                <kbd className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold shadow-xs dark:bg-slate-900/70">
                  2
                </kbd>
                <CheckCircle2 className="h-4 w-4" />
                알고 있어요
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Keyboard Shortcut Bar */}
      <div className="hidden items-center justify-center gap-5 text-xs text-slate-400 dark:text-slate-500 sm:flex">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" />
          단축키:
        </span>
        {quizMode === 'multiple_choice' && (
          <>
            <span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                1
              </kbd>
              –
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                4
              </kbd>{' '}
              보기 선택
            </span>
            <span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                Enter
              </kbd>{' '}
              다음 문제
            </span>
          </>
        )}
        {quizMode === 'typing' && (
          <span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
              Enter
            </kbd>{' '}
            정답 확인 / 다음 문제
          </span>
        )}
        {quizMode === 'flashcard' && (
          <>
            <span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                Space
              </kbd>{' '}
              정답 확인
            </span>
            <span>
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                1
              </kbd>
              /
              <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                2
              </kbd>{' '}
              자가 체크
            </span>
          </>
        )}
        <span>
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
            R
          </kbd>{' '}
          발음 듣기
        </span>
      </div>
    </div>
  );
}
