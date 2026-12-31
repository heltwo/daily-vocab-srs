import { CheckCircle2, Volume2, XCircle } from 'lucide-react';
import { VocabItem } from '../types/vocab';
import { TypingComparisonResult } from '../utils/diff';

export function QuizSentence({ sentence }: { sentence: string }) {
  const parts = sentence.split(/(_{3,})/);
  if (parts.length === 1) {
    return <span>{sentence}</span>;
  }
  return (
    <>
      {parts.map((part, idx) =>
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
      )}
    </>
  );
}

export function TypingFeedbackBox({
  result,
  expression,
  ttsSupported,
  speakingText,
  onSpeak,
}: {
  result: TypingComparisonResult;
  expression: string;
  ttsSupported: boolean;
  speakingText: string | null;
  onSpeak: (text: string) => void;
}) {
  return (
    <div
      className={`rounded-2xl border p-5 ${
        result.isCorrect
          ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/70 dark:bg-emerald-950/35'
          : 'border-rose-200 bg-rose-50/70 dark:border-rose-900/70 dark:bg-rose-950/35'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {result.isCorrect ? (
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
            onClick={() => onSpeak(expression)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              speakingText === expression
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
        {!result.isCorrect && (
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="w-16 shrink-0 font-sans text-xs font-semibold text-slate-500 dark:text-slate-400">
              내 입력
            </span>
            <div className="flex flex-wrap items-center">
              {result.normalizedInput ? (
                result.inputFeedback.map((seg, i) => (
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
                <span className="font-sans text-sm italic text-slate-400">(미입력)</span>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-baseline gap-2">
          <span className="w-16 shrink-0 font-sans text-xs font-semibold text-slate-500 dark:text-slate-400">
            정답
          </span>
          <div className="flex flex-wrap items-center font-bold">
            {result.targetFeedback.map((seg, i) => (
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
  );
}

export function ExampleList({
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
