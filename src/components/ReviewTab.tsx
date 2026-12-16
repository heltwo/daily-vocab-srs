import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  HelpCircle,
  Keyboard,
  Layers,
  Lightbulb,
  PartyPopper,
  PlusCircle,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { AppTab, ReviewMode, ReviewRating, VocabItem } from '../types/vocab';
import { isDueForReview } from '../utils/date';
import { compareTypingAnswer, TypingComparisonResult } from '../utils/diff';
import { calculateSM2, formatIntervalLabel } from '../utils/sm2';
import { isTTSSupported, speakEnglish, stopSpeaking } from '../utils/tts';
import { TypeBadge } from './TypeBadge';

interface ReviewTabProps {
  items: VocabItem[];
  todayReviewedCount: number;
  onRateItem: (item: VocabItem, rating: ReviewRating) => Promise<void>;
  onNavigate: (tab: AppTab) => void;
  onSeedSamples?: () => Promise<void>;
}

const RATING_CONFIG: Array<{
  rating: ReviewRating;
  label: string;
  keyHint: string;
  buttonClass: string;
}> = [
  {
    rating: 1,
    label: '다시',
    keyHint: '1',
    buttonClass:
      'border-rose-200 bg-rose-50/80 text-rose-700 hover:border-rose-300 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70',
  },
  {
    rating: 2,
    label: '어려움',
    keyHint: '2',
    buttonClass:
      'border-amber-200 bg-amber-50/80 text-amber-700 hover:border-amber-300 hover:bg-amber-100 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70',
  },
  {
    rating: 3,
    label: '보통',
    keyHint: '3',
    buttonClass:
      'border-indigo-200 bg-indigo-50/80 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 dark:border-indigo-900/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-950/70',
  },
  {
    rating: 4,
    label: '쉬움',
    keyHint: '4',
    buttonClass:
      'border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70',
  },
];

function renderQuizSentence(sentence: string) {
  const parts = sentence.split(/(_{3,})/);
  if (parts.length === 1) {
    return <span>{sentence}</span>;
  }
  return parts.map((part, idx) =>
    /^_{3,}$/.test(part) ? (
      <span
        key={idx}
        className="mx-1 inline-block min-w-[5.5rem] rounded-lg border-b-2 border-indigo-500 bg-indigo-50 px-3 py-0.5 text-center font-semibold tracking-widest text-indigo-600 dark:border-indigo-400 dark:bg-indigo-950/70 dark:text-indigo-300"
      >
        _____
      </span>
    ) : (
      <span key={idx}>{part}</span>
    )
  );
}

export function ReviewTab({
  items,
  todayReviewedCount,
  onRateItem,
  onNavigate,
  onSeedSamples,
}: ReviewTabProps) {
  const [mode, setMode] = useState<ReviewMode>('flashcard');
  const [isRevealed, setIsRevealed] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [typingResult, setTypingResult] = useState<TypingComparisonResult | null>(null);
  const [showTypingHint, setShowTypingHint] = useState(false);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [sessionCompleted, setSessionCompleted] = useState(0);
  const [requeueMap, setRequeueMap] = useState<Record<string, number>>({});
  const [isRatingBusy, setIsRatingBusy] = useState(false);

  const requeueSeqRef = useRef(1);
  const typingInputRef = useRef<HTMLInputElement>(null);
  const ttsSupported = isTTSSupported();

  const dueItems = useMemo(() => {
    const due = items.filter((item) => isDueForReview(item.nextReviewDate));
    return [...due].sort((a, b) => {
      const orderA = requeueMap[a.id] ?? 0;
      const orderB = requeueMap[b.id] ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      return a.nextReviewDate.localeCompare(b.nextReviewDate);
    });
  }, [items, requeueMap]);

  const currentCard = dueItems[0] ?? null;
  const totalForProgress = sessionCompleted + dueItems.length;
  const progressPercent =
    totalForProgress > 0 ? Math.round((sessionCompleted / totalForProgress) * 100) : 100;

  const resetCardState = useCallback(() => {
    stopSpeaking();
    setSpeakingText(null);
    setIsRevealed(false);
    setTypedAnswer('');
    setTypingResult(null);
    setShowTypingHint(false);
  }, []);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  // Auto-focus typing input when card or mode changes
  useEffect(() => {
    if (mode === 'typing' && !isRevealed && currentCard) {
      const timer = window.setTimeout(() => {
        typingInputRef.current?.focus();
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [mode, isRevealed, currentCard]);

  const handleSpeak = useCallback((text: string) => {
    if (!text.trim()) return;
    speakEnglish(text, {
      onStart: () => setSpeakingText(text),
      onEnd: () => setSpeakingText((prev) => (prev === text ? null : prev)),
    });
  }, []);

  const handleModeSwitch = (nextMode: ReviewMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    resetCardState();
  };

  const handleTypingSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!currentCard || isRevealed) return;
    const result = compareTypingAnswer(typedAnswer, currentCard.expression);
    setTypingResult(result);
    setIsRevealed(true);
    typingInputRef.current?.blur();
  };

  const handleRate = useCallback(
    async (rating: ReviewRating) => {
      if (!currentCard || isRatingBusy) return;
      setIsRatingBusy(true);
      try {
        await onRateItem(currentCard, rating);
        if (rating === 1) {
          // Again: push to back of today's queue
          const nextSeq = requeueSeqRef.current++;
          setRequeueMap((prev) => ({ ...prev, [currentCard.id]: nextSeq }));
        } else {
          setSessionCompleted((prev) => prev + 1);
        }
        resetCardState();
      } finally {
        setIsRatingBusy(false);
      }
    },
    [currentCard, isRatingBusy, onRateItem, resetCardState]
  );

  // Keyboard shortcuts: Space (flip), R (TTS), 1-4 (SM-2 rating)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentCard) return;
      const target = e.target as HTMLElement | null;
      const isTypingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTypingField) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space' && mode === 'flashcard' && !isRevealed) {
        e.preventDefault();
        setIsRevealed(true);
        return;
      }

      if ((e.key === 'r' || e.key === 'R') && isRevealed) {
        e.preventDefault();
        handleSpeak(currentCard.expression);
        return;
      }

      if (isRevealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        void handleRate(Number(e.key) as ReviewRating);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, mode, isRevealed, handleSpeak, handleRate]);

  // Empty / Completed state
  if (!currentCard) {
    const isCompletelyEmpty = items.length === 0;
    return (
      <div className="mx-auto max-w-2xl py-6 animate-fade-slide">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-12">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            {isCompletelyEmpty ? (
              <Sparkles className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
            ) : (
              <PartyPopper className="h-8 w-8" />
            )}
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isCompletelyEmpty
              ? '아직 등록된 표현이 없어요!'
              : '오늘의 복습을 모두 완료했어요!'}
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {isCompletelyEmpty ? (
              '새 표현을 직접 추가하거나 추천 구동사·구문 샘플 5개로 바로 복습을 시작해 보세요.'
            ) : (
              <>
                오늘 복습 예정인 카드가 더 이상 없습니다.
                {todayReviewedCount > 0 && (
                  <>
                    {' '}
                    오늘 총{' '}
                    <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                      {todayReviewedCount}회
                    </span>
                    의 복습을 마쳤어요.
                  </>
                )}
              </>
            )}
          </p>

          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => onNavigate('add')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
            >
              <PlusCircle className="h-4 w-4" />새 표현 추가하기
            </button>
            {isCompletelyEmpty && onSeedSamples ? (
              <button
                type="button"
                onClick={() => void onSeedSamples()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
              >
                <Sparkles className="h-4 w-4" />
                추천 샘플 5개로 시작하기
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                전체 목록에서 강제 복습하기
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isRequeuedCard = Boolean(requeueMap[currentCard.id]);

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-fade-slide">
      {/* Top Progress & Mode Switcher */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900 dark:text-white sm:text-lg">
                오늘의 복습
              </h1>
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                남은 카드 {dueItems.length}개
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              세션 완료 {sessionCompleted}개 · 오늘 누적 복습 {todayReviewedCount}회
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => handleModeSwitch('flashcard')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:flex-initial sm:text-sm ${
                mode === 'flashcard'
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Layers className="h-4 w-4" />
              플래시카드
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('typing')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:flex-initial sm:text-sm ${
                mode === 'typing'
                  ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Keyboard className="h-4 w-4" />
              타이핑 테스트
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>오늘의 진행률</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {sessionCompleted} / {totalForProgress} ({progressPercent}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300"
              style={{ width: `${Math.max(progressPercent, dueItems.length > 0 ? 4 : 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Study Card */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* Card Header Metadata */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800/80 sm:px-7">
          <div className="flex items-center gap-2">
            <TypeBadge type={currentCard.type} />
            {isRequeuedCard && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                <RotateCcw className="h-3 w-3" />
                재복습
              </span>
            )}
          </div>
          <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
            연속 {currentCard.repetition}회 · 간격 {currentCard.interval}일
          </span>
        </div>

        {/* FLASHCARD MODE */}
        {mode === 'flashcard' && (
          <div className="p-6 sm:p-8">
            {!isRevealed ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setIsRevealed(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.code === 'Space') {
                    e.preventDefault();
                    setIsRevealed(true);
                  }
                }}
                className="group flex min-h-[270px] cursor-pointer flex-col items-center justify-between rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center transition hover:border-indigo-300 hover:bg-indigo-50/30 dark:border-slate-700/80 dark:bg-slate-800/30 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/20 sm:p-8"
              >
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  한국어 뜻을 보고 영어 표현을 떠올려 보세요
                </span>

                <div className="my-6 max-w-xl space-y-4">
                  <p className="text-2xl font-bold leading-snug text-slate-900 dark:text-white sm:text-3xl">
                    {currentCard.meaning}
                  </p>
                  {currentCard.nuance && (
                    <div className="inline-flex items-start gap-2 rounded-xl bg-amber-50/80 px-4 py-3 text-left text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm">
                      <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                      <span>{currentCard.nuance}</span>
                    </div>
                  )}
                </div>

                <div className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-indigo-600 shadow-sm ring-1 ring-slate-200 transition group-hover:ring-indigo-300 dark:bg-slate-800 dark:text-indigo-400 dark:ring-slate-700">
                  <Eye className="h-4 w-4" />
                  클릭하거나 <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-700">Space</kbd> 를 눌러 정답 확인
                </div>
              </div>
            ) : (
              <div className="space-y-6 animate-fade-slide">
                {/* Revealed Expression + TTS */}
                <div className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-indigo-50/60 p-5 dark:bg-indigo-950/30 sm:flex-row sm:items-center sm:p-6">
                  <div>
                    <div className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      영어 표현
                    </div>
                    <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                      {currentCard.expression}
                    </h2>
                    <p className="mt-1.5 text-base font-medium text-slate-700 dark:text-slate-300">
                      {currentCard.meaning}
                    </p>
                  </div>

                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => handleSpeak(currentCard.expression)}
                      title="원어민 발음 듣기 (단축키 R)"
                      className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                        speakingText === currentCard.expression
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

                {/* Nuance */}
                {currentCard.nuance && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/25">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Lightbulb className="h-3.5 w-3.5" />
                      뉘앙스 & 사용 포인트
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {currentCard.nuance}
                    </p>
                  </div>
                )}

                {/* Examples */}
                <ExampleList
                  examples={currentCard.examples}
                  ttsSupported={ttsSupported}
                  speakingText={speakingText}
                  onSpeak={handleSpeak}
                />
              </div>
            )}
          </div>
        )}

        {/* TYPING TEST MODE */}
        {mode === 'typing' && (
          <div className="space-y-6 p-6 sm:p-8">
            {/* Prompt: Meaning & Blank Quiz Sentence */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    빈칸에 들어갈 영어 표현을 입력하세요
                  </span>
                  <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
                    {currentCard.meaning}
                  </h2>
                </div>
                {currentCard.nuance && !isRevealed && (
                  <button
                    type="button"
                    onClick={() => setShowTypingHint((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-amber-500" />
                    {showTypingHint ? '힌트 숨기기' : '뉘앙스 힌트'}
                  </button>
                )}
              </div>

              {showTypingHint && !isRevealed && currentCard.nuance && (
                <div className="rounded-xl bg-amber-50/80 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 sm:text-sm animate-fade-slide">
                  {currentCard.nuance}
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 text-base font-medium leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-100 sm:text-lg">
                {renderQuizSentence(currentCard.quizSentence)}
              </div>
            </div>

            {/* Typing Input Form */}
            {!isRevealed ? (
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
                  대소문자와 앞뒤 공백은 자동으로 무시됩니다. 모르겠으면 빈칸으로 Enter를 눌러 정답을 확인하세요.
                </p>
              </form>
            ) : (
              <div className="space-y-5 animate-fade-slide">
                {/* Typing Feedback Box */}
                {typingResult && (
                  <div
                    className={`rounded-2xl border p-5 ${
                      typingResult.isCorrect
                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/35'
                        : 'border-rose-200 bg-rose-50/70 dark:border-rose-900/70 dark:bg-rose-950/35'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {typingResult.isCorrect ? (
                          <>
                            <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                            <span className="font-bold text-emerald-800 dark:text-emerald-200">
                              정확해요! 완벽하게 입력했습니다.
                            </span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                            <span className="font-bold text-rose-800 dark:text-rose-200">
                              아쉬워요! 틀린 철자를 확인해 보세요.
                            </span>
                          </>
                        )}
                      </div>

                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => handleSpeak(currentCard.expression)}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            speakingText === currentCard.expression
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200 hover:bg-indigo-50 dark:bg-slate-800 dark:text-indigo-300 dark:ring-slate-700'
                          }`}
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                          발음 듣기 (R)
                        </button>
                      )}
                    </div>

                    {/* Visual Diff Comparison */}
                    <div className="mt-4 space-y-2.5 font-mono text-base sm:text-lg">
                      {!typingResult.isCorrect && (
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="w-16 shrink-0 font-sans text-xs font-semibold text-slate-500 dark:text-slate-400">
                            내 입력
                          </span>
                          <div className="flex flex-wrap items-center">
                            {typingResult.normalizedInput ? (
                              typingResult.inputFeedback.map((seg, i) => (
                                <span
                                  key={i}
                                  className={
                                    seg.status === 'wrong'
                                      ? 'rounded bg-rose-200/90 px-0.5 font-bold text-rose-800 line-through decoration-rose-600 dark:bg-rose-900/80 dark:text-rose-200'
                                      : 'text-slate-800 dark:text-slate-200'
                                  }
                                >
                                  {seg.char === ' ' ? '\u00A0' : seg.char}
                                </span>
                              ))
                            ) : (
                              <span className="font-sans text-sm italic text-slate-400">
                                (미입력)
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="w-16 shrink-0 font-sans text-xs font-semibold text-slate-500 dark:text-slate-400">
                          정답
                        </span>
                        <div className="flex flex-wrap items-center font-bold">
                          {typingResult.targetFeedback.map((seg, i) => (
                            <span
                              key={i}
                              className={
                                seg.status === 'missing'
                                  ? 'rounded bg-amber-200/90 px-0.5 text-amber-950 underline decoration-amber-600 decoration-2 underline-offset-4 dark:bg-amber-800/80 dark:text-amber-100'
                                  : 'text-emerald-700 dark:text-emerald-300'
                              }
                            >
                              {seg.char === ' ' ? '\u00A0' : seg.char}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Nuance */}
                {currentCard.nuance && (
                  <div className="rounded-2xl border border-amber-200/70 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/25">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Lightbulb className="h-3.5 w-3.5" />
                      뉘앙스 & 메모
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {currentCard.nuance}
                    </p>
                  </div>
                )}

                {/* Examples */}
                <ExampleList
                  examples={currentCard.examples}
                  ttsSupported={ttsSupported}
                  speakingText={speakingText}
                  onSpeak={handleSpeak}
                />
              </div>
            )}
          </div>
        )}

        {/* SM-2 Rating Footer (visible once revealed) */}
        {isRevealed && (
          <div className="border-t border-slate-100 bg-slate-50/80 p-5 dark:border-slate-800 dark:bg-slate-900/60 sm:px-8 sm:py-6 animate-fade-slide">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                얼마나 잘 기억났나요? (SM-2 간격 반복 평가)
              </span>
              <span className="hidden text-xs text-slate-400 dark:text-slate-500 sm:inline">
                키보드 1 ~ 4 단축키로 빠르게 선택
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RATING_CONFIG.map(({ rating, label, keyHint, buttonClass }) => {
                const preview = calculateSM2(currentCard, rating);
                return (
                  <button
                    key={rating}
                    type="button"
                    disabled={isRatingBusy}
                    onClick={() => void handleRate(rating)}
                    className={`group flex flex-col items-center justify-center gap-1 rounded-2xl border px-3 py-3 text-center transition active:scale-[0.98] disabled:opacity-50 ${buttonClass}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <kbd className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold shadow-xs dark:bg-slate-900/70">
                        {keyHint}
                      </kbd>
                      <span className="text-sm font-bold">{label}</span>
                    </div>
                    <span className="text-[11px] font-medium opacity-80">
                      {formatIntervalLabel(preview.interval)}
                    </span>
                  </button>
                );
              })}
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
        <span>
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
            Space
          </kbd>{' '}
          카드 뒤집기
        </span>
        <span>
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
            R
          </kbd>{' '}
          발음 듣기
        </span>
        <span>
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
            1
          </kbd>
          –
          <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
            4
          </kbd>{' '}
          난이도 평가
        </span>
      </div>
    </div>
  );
}

function ExampleList({
  examples,
  ttsSupported,
  speakingText,
  onSpeak,
}: {
  examples: VocabItem['examples'];
  ttsSupported: boolean;
  speakingText: string | null;
  onSpeak: (text: string) => void;
}) {
  const validExamples = examples.filter((ex) => ex.en.trim() || ex.ko.trim());
  if (validExamples.length === 0) return null;

  return (
    <div className="space-y-2.5">
      <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">실생활 예문</div>
      <div className="space-y-2.5">
        {validExamples.map((ex, idx) => (
          <div
            key={idx}
            className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <div className="space-y-1">
              {ex.en && (
                <p className="text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100 sm:text-base">
                  {ex.en}
                </p>
              )}
              {ex.ko && (
                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
                  {ex.ko}
                </p>
              )}
            </div>
            {ttsSupported && ex.en && (
              <button
                type="button"
                onClick={() => onSpeak(ex.en)}
                aria-label="예문 발음 듣기"
                title="예문 발음 듣기"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                  speakingText === ex.en
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white text-slate-500 ring-1 ring-slate-200 hover:text-indigo-600 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700 dark:hover:text-indigo-300'
                }`}
              >
                <Volume2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
