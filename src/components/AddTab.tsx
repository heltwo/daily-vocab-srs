import { FormEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  FileSpreadsheet,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { generateVocabWithAI, isGeminiConfigured } from '../services/aiService';
import { DEFAULT_VOCAB_TYPE, NewVocabInput, VocabItem, VocabType } from '../types/vocab';
import { generateQuizSentence } from '../utils/diff';

interface AddTabProps {
  existingItems: VocabItem[];
  onAddSingle: (input: NewVocabInput) => Promise<void>;
  onBulkAdd: (inputs: NewVocabInput[]) => Promise<void>;
  onOverwriteExisting: (updated: VocabItem) => Promise<void>;
  onForceReview: (id: string) => Promise<void>;
  onNavigateToLibrary: (initialQuery?: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

function normalizeExpressionKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

type AddMode = 'single' | 'bulk';

const BULK_SAMPLE_TEXT = `figure out / 알아내다, 이해하다 / 고민 끝에 답을 찾아낼 때 자주 사용
wrap up / 마무리하다, 끝내다 / 회의나 업무를 정리하고 마칠 때
on the same page / 의견이 일치하는, 같은 이해를 공유하는
take a rain check / 다음으로 미루다 / 초대를 정중히 거절하며 다음을 기약할 때`;

function splitAtMostTwo(text: string, delimiter: RegExp): [string, string, string] {
  const firstMatch = delimiter.exec(text);
  if (!firstMatch) {
    return [text.trim(), '', ''];
  }
  const expr = text.slice(0, firstMatch.index).trim();
  const afterFirst = text.slice(firstMatch.index + 1);

  const secondMatch = delimiter.exec(afterFirst);
  if (!secondMatch) {
    return [expr, afterFirst.trim(), ''];
  }
  const mean = afterFirst.slice(0, secondMatch.index).trim();
  const note = afterFirst.slice(secondMatch.index + 1).trim();
  return [expr, mean, note];
}

function parseBulkLine(raw: string): [string, string, string] {
  const slashIdx = raw.indexOf('/');
  const pipeIdx = raw.indexOf('|');

  if (pipeIdx !== -1 && (slashIdx === -1 || pipeIdx < slashIdx)) {
    return splitAtMostTwo(raw, /\|/);
  }
  if (slashIdx !== -1) {
    return splitAtMostTwo(raw, /[\/|]/);
  }
  return [raw.trim(), '', ''];
}

type BulkRowStatus = 'new' | 'duplicate_db' | 'duplicate_input' | 'invalid';

interface ParsedBulkRow {
  lineNumber: number;
  expression: string;
  meaning: string;
  nuance: string;
  status: BulkRowStatus;
  existingMeaning?: string;
}

export function AddTab({
  existingItems,
  onAddSingle,
  onBulkAdd,
  onOverwriteExisting,
  onForceReview,
  onNavigateToLibrary,
  onNotify,
}: AddTabProps) {
  const [addMode, setAddMode] = useState<AddMode>('single');

  // Single form state
  const [detectedType, setDetectedType] = useState<VocabType>(DEFAULT_VOCAB_TYPE);
  const [expression, setExpression] = useState('');
  const [meaning, setMeaning] = useState('');
  const [nuance, setNuance] = useState('');
  const [ex1En, setEx1En] = useState('');
  const [ex1Ko, setEx1Ko] = useState('');
  const [ex2En, setEx2En] = useState('');
  const [ex2Ko, setEx2Ko] = useState('');
  const [quizSentence, setQuizSentence] = useState('');

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Bulk import state
  const [bulkText, setBulkText] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);

  const geminiReady = isGeminiConfigured();

  // Normalized lookup map of existing expressions
  const existingMap = useMemo(() => {
    const map = new Map<string, VocabItem>();
    for (const item of existingItems) {
      const key = normalizeExpressionKey(item.expression);
      if (key && !map.has(key)) {
        map.set(key, item);
      }
    }
    return map;
  }, [existingItems]);

  // Real-time duplicate check for single form
  const duplicateItem = useMemo(() => {
    const key = normalizeExpressionKey(expression);
    if (!key) return null;
    return existingMap.get(key) ?? null;
  }, [expression, existingMap]);

  const parsedBulkRows = useMemo<ParsedBulkRow[]>(() => {
    const seenInInput = new Set<string>();
    return bulkText
      .split(/\r?\n/)
      .map((line, index) => ({ raw: line.trim(), lineNumber: index + 1 }))
      .filter((item) => item.raw.length > 0)
      .map(({ raw, lineNumber }) => {
        const [expr, mean, note] = parseBulkLine(raw);
        if (!expr || !mean) {
          return {
            lineNumber,
            expression: expr,
            meaning: mean,
            nuance: note,
            status: 'invalid' as const,
          };
        }

        const key = normalizeExpressionKey(expr);
        const existing = existingMap.get(key);
        if (existing) {
          return {
            lineNumber,
            expression: expr,
            meaning: mean,
            nuance: note,
            status: 'duplicate_db' as const,
            existingMeaning: existing.meaning,
          };
        }

        if (seenInInput.has(key)) {
          return {
            lineNumber,
            expression: expr,
            meaning: mean,
            nuance: note,
            status: 'duplicate_input' as const,
          };
        }

        seenInInput.add(key);
        return {
          lineNumber,
          expression: expr,
          meaning: mean,
          nuance: note,
          status: 'new' as const,
        };
      });
  }, [bulkText, existingMap]);

  const newBulkRows = useMemo(
    () => parsedBulkRows.filter((row) => row.status === 'new'),
    [parsedBulkRows]
  );

  const duplicateBulkCount = useMemo(
    () =>
      parsedBulkRows.filter(
        (row) => row.status === 'duplicate_db' || row.status === 'duplicate_input'
      ).length,
    [parsedBulkRows]
  );

  const invalidBulkCount = useMemo(
    () => parsedBulkRows.filter((row) => row.status === 'invalid').length,
    [parsedBulkRows]
  );

  const resetSingleForm = () => {
    setDetectedType(DEFAULT_VOCAB_TYPE);
    setExpression('');
    setMeaning('');
    setNuance('');
    setEx1En('');
    setEx1Ko('');
    setEx2En('');
    setEx2Ko('');
    setQuizSentence('');
    setAiError(null);
    setSubmitError(null);
  };

  const handleAiAutoFill = async () => {
    if (!expression.trim() && !meaning.trim()) {
      setAiError('영어 표현 또는 한글 뜻 중 하나 이상을 먼저 입력해 주세요.');
      return;
    }

    setAiError(null);
    setIsAiLoading(true);
    try {
      const result = await generateVocabWithAI({
        expression: expression.trim() || undefined,
        meaning: meaning.trim() || undefined,
      });

      setDetectedType(result.type);
      setExpression(result.expression);
      setMeaning(result.meaning);
      setNuance(result.nuance);
      setEx1En(result.examples[0]?.en ?? '');
      setEx1Ko(result.examples[0]?.ko ?? '');
      setEx2En(result.examples[1]?.en ?? '');
      setEx2Ko(result.examples[1]?.ko ?? '');
      setQuizSentence(result.quizSentence);
      onNotify('success', 'AI가 예문과 뉘앙스를 자동으로 채웠습니다.');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'AI 자동 채우기 중 오류가 발생했습니다.';
      setAiError(message);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleAutoQuizSentence = () => {
    if (!expression.trim()) {
      onNotify('info', '먼저 영어 표현을 입력해 주세요.');
      return;
    }
    const sourceExample = ex1En.trim() || ex2En.trim();
    setQuizSentence(generateQuizSentence(expression, sourceExample));
  };

  const handleSingleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmedExpression = expression.trim();
    const trimmedMeaning = meaning.trim();

    if (!trimmedExpression || !trimmedMeaning) {
      const msg = '영어 표현과 한글 뜻은 필수 입력 항목입니다.';
      setSubmitError(msg);
      onNotify('error', msg);
      return;
    }

    if (duplicateItem) {
      const msg = `이미 등록된 표현입니다. (기존 뜻: ${duplicateItem.meaning}) 전체 목록에서 수정하거나 덮어쓰기를 이용해 주세요.`;
      setSubmitError(msg);
      onNotify('error', msg);
      return;
    }

    setIsSubmitting(true);
    try {
      await onAddSingle({
        type: detectedType,
        expression: trimmedExpression,
        meaning: trimmedMeaning,
        nuance: nuance.trim(),
        examples: [
          { en: ex1En.trim(), ko: ex1Ko.trim() },
          { en: ex2En.trim(), ko: ex2Ko.trim() },
        ],
        quizSentence: quizSentence.trim()
          ? quizSentence.trim()
          : generateQuizSentence(trimmedExpression, ex1En.trim() || ex2En.trim()),
      });
      resetSingleForm();
      onNotify('success', `"${trimmedExpression}" 표현이 오늘의 복습에 추가되었습니다.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '표현 저장에 실패했습니다.';
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOverwriteDuplicate = async () => {
    if (!duplicateItem) return;
    setSubmitError(null);

    if (!meaning.trim()) {
      const msg = '기존 항목을 덮어쓰려면 한글 뜻을 입력해 주세요.';
      setSubmitError(msg);
      onNotify('error', msg);
      return;
    }

    setIsSubmitting(true);
    try {
      const nextExamples = [
        {
          en: ex1En.trim() || duplicateItem.examples[0]?.en || '',
          ko: ex1Ko.trim() || duplicateItem.examples[0]?.ko || '',
        },
        {
          en: ex2En.trim() || duplicateItem.examples[1]?.en || '',
          ko: ex2Ko.trim() || duplicateItem.examples[1]?.ko || '',
        },
      ];
      await onOverwriteExisting({
        ...duplicateItem,
        type: duplicateItem.type || detectedType,
        expression: expression.trim(),
        meaning: meaning.trim(),
        nuance: nuance.trim() || duplicateItem.nuance,
        examples: nextExamples,
        quizSentence: quizSentence.trim()
          ? quizSentence.trim()
          : duplicateItem.quizSentence ||
            generateQuizSentence(expression.trim(), nextExamples[0].en || nextExamples[1].en),
      });
      resetSingleForm();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '표현 덮어쓰기에 실패했습니다.';
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForceReviewDuplicate = async (id: string) => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await onForceReview(id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '복습 일정 초기화에 실패했습니다.';
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBulkSubmit = async () => {
    setBulkError(null);
    const totalCandidateCount = newBulkRows.length + duplicateBulkCount;
    if (totalCandidateCount === 0) {
      const msg = '등록할 유효한 항목이 없습니다. "영어 표현 / 한글 뜻" 형식으로 입력해 주세요.';
      setBulkError(msg);
      onNotify('error', msg);
      return;
    }

    if (newBulkRows.length === 0) {
      onNotify(
        'info',
        `총 ${totalCandidateCount}개 중 0개 신규 등록 완료 (중복 ${duplicateBulkCount}개 제외)`
      );
      return;
    }

    setIsBulkSubmitting(true);
    try {
      const inputs: NewVocabInput[] = newBulkRows.map((row) => ({
        type: DEFAULT_VOCAB_TYPE,
        expression: row.expression,
        meaning: row.meaning,
        nuance: row.nuance,
        examples: [
          { en: '', ko: '' },
          { en: '', ko: '' },
        ],
        quizSentence: generateQuizSentence(row.expression),
      }));
      await onBulkAdd(inputs);
      setBulkText('');
      onNotify(
        'success',
        `총 ${totalCandidateCount}개 중 ${inputs.length}개 신규 등록 완료 (중복 ${duplicateBulkCount}개 제외)`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '일괄 등록에 실패했습니다.';
      setBulkError(msg);
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 animate-fade-slide">
      {/* Header & Single/Bulk Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            새 표현 추가
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            직접 입력하거나 AI 자동 채우기, 일괄 등록으로 나만의 표현 노트를 쌓아보세요.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setAddMode('single')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
              addMode === 'single'
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Plus className="h-4 w-4" />
            단일 등록
          </button>
          <button
            type="button"
            onClick={() => setAddMode('bulk')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
              addMode === 'bulk'
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            일괄 등록
          </button>
        </div>
      </div>

      {/* SINGLE REGISTRATION FORM */}
      {addMode === 'single' && (
        <form
          onSubmit={handleSingleSubmit}
          className="space-y-6 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7"
        >
          {/* Core Fields + AI Auto-Fill */}
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="vocab-expression"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  영어 표현 <span className="text-rose-500">*</span>
                </label>
                <input
                  id="vocab-expression"
                  type="text"
                  value={expression}
                  onChange={(e) => setExpression(e.target.value)}
                  placeholder="예: come close to"
                  className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 dark:bg-slate-950 dark:text-white ${
                    duplicateItem
                      ? 'border-amber-400 focus:border-amber-500 focus:ring-amber-500/20 dark:border-amber-600'
                      : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="vocab-meaning"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  한글 뜻 <span className="text-rose-500">*</span>
                </label>
                <input
                  id="vocab-meaning"
                  type="text"
                  value={meaning}
                  onChange={(e) => setMeaning(e.target.value)}
                  placeholder="예: ~할 뻔하다"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>

            {/* Duplicate Expression Warning Banner */}
            {duplicateItem && (
              <div className="space-y-2.5 rounded-2xl border border-amber-300/90 bg-amber-50/90 p-4 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-100 animate-fade-slide">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      ⚠️ 이미 등록된 표현입니다. (기존 뜻: {duplicateItem.meaning})
                    </p>
                    <p className="text-amber-800/90 dark:text-amber-200/80">
                      중복 등록은 방지됩니다. 기존 항목을 확인·수정하거나 현재 입력 내용으로 덮어쓸 수 있어요.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => onNavigateToLibrary(duplicateItem.expression)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 shadow-2xs ring-1 ring-amber-300 transition hover:bg-amber-100/70 dark:bg-slate-900 dark:text-amber-200 dark:ring-amber-700 dark:hover:bg-slate-800"
                  >
                    전체 목록에서 확인
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleOverwriteDuplicate()}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
                  >
                    <RefreshCw className="h-3 w-3" />
                    현재 내용으로 덮어쓰기
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleForceReviewDuplicate(duplicateItem.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    복습 주기 오늘로 초기화
                  </button>
                </div>
              </div>
            )}

            {/* AI Auto-fill Bar */}
            <div className="flex flex-col gap-3 rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/80 via-violet-50/70 to-sky-50/70 p-4 dark:border-indigo-900/60 dark:from-indigo-950/40 dark:via-violet-950/30 dark:to-slate-900 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Gemini AI 자동 완성 (gemini-3.5-flash-lite)
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {geminiReady
                    ? '영어 표현이나 한글 뜻 중 하나만 입력하고 버튼을 누르면 나머지를 자동으로 채워줍니다.'
                    : '.env에 VITE_GEMINI_API_KEY가 미설정 상태입니다. 키 없이도 아래 항목을 직접 입력할 수 있어요.'}
                </p>
              </div>
              <button
                type="button"
                disabled={isAiLoading}
                onClick={() => void handleAiAutoFill()}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/25 transition hover:bg-indigo-700 disabled:opacity-60 sm:text-sm"
              >
                {isAiLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    AI 생성 중...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    ✨ AI 자동 채우기
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                <span>{aiError}</span>
              </div>
            )}
          </div>

          {/* Nuance Memo */}
          <div>
            <label
              htmlFor="vocab-nuance"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              뉘앙스 & 메모 (사용 상황, 전치사 주의점 등)
            </label>
            <textarea
              id="vocab-nuance"
              rows={2}
              value={nuance}
              onChange={(e) => setNuance(e.target.value)}
              placeholder="예: 전치사 to 뒤에 동명사(-ing)나 명사가 옵니다."
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {/* Examples (2 pairs) */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              실생활 예문 (2개)
            </div>
            <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                예문 1
              </div>
              <input
                type="text"
                value={ex1En}
                onChange={(e) => setEx1En(e.target.value)}
                placeholder="영어 예문 1"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <input
                type="text"
                value={ex1Ko}
                onChange={(e) => setEx1Ko(e.target.value)}
                placeholder="한글 해석 1"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            <div className="grid gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/30">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                예문 2
              </div>
              <input
                type="text"
                value={ex2En}
                onChange={(e) => setEx2En(e.target.value)}
                placeholder="영어 예문 2"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
              <input
                type="text"
                value={ex2Ko}
                onChange={(e) => setEx2Ko(e.target.value)}
                placeholder="한글 해석 2"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          {/* Quiz Sentence */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="vocab-quiz"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                빈칸 퀴즈 문장 (타이핑 테스트용)
              </label>
              <button
                type="button"
                onClick={handleAutoQuizSentence}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
              >
                <Wand2 className="h-3.5 w-3.5" />
                예문에서 빈칸 자동 생성
              </button>
            </div>
            <input
              id="vocab-quiz"
              type="text"
              value={quizSentence}
              onChange={(e) => setQuizSentence(e.target.value)}
              placeholder="비워두면 예문 1에서 _____ 빈칸 문장을 자동 생성합니다"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {submitError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span className="break-words">{submitError}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={resetSingleForm}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
              초기화
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  등록 중...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  표현 등록하기
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* BULK IMPORT SECTION */}
      {addMode === 'bulk' && (
        <div className="space-y-5 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                일괄 등록 (Bulk Import)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                한 줄에 하나씩{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-indigo-600 dark:bg-slate-800 dark:text-indigo-300">
                  영어 표현 / 한글 뜻
                </code>{' '}
                형식으로 붙여넣으세요. (선택적으로{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono dark:bg-slate-800">
                  / 뉘앙스 메모
                </code>{' '}
                추가 가능)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBulkText(BULK_SAMPLE_TEXT)}
              className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              예시 텍스트 넣기
            </button>
          </div>

          <textarea
            rows={7}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`drop by / (잠깐) 들르다\ncome close to / ~할 뻔하다\nlose track of time / 시간 가는 줄 모르다`}
            className="w-full rounded-2xl border border-slate-300 bg-slate-50/50 p-4 font-mono text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />

          {/* Live Preview */}
          {parsedBulkRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  미리보기 (총 {parsedBulkRows.length}줄 · 신규{' '}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {newBulkRows.length}개
                  </span>
                  )
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  {duplicateBulkCount > 0 && (
                    <span className="font-medium text-amber-600 dark:text-amber-400">
                      중복 {duplicateBulkCount}개 자동 제외
                    </span>
                  )}
                  {invalidBulkCount > 0 && (
                    <span className="font-medium text-rose-600 dark:text-rose-400">
                      형식 오류 {invalidBulkCount}줄 건너뜀
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-60 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/80 dark:text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2 font-semibold">영어 표현</th>
                      <th className="px-3.5 py-2 font-semibold">한글 뜻</th>
                      <th className="hidden px-3.5 py-2 font-semibold sm:table-cell">뉘앙스</th>
                      <th className="px-3.5 py-2 text-right font-semibold">상태</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsedBulkRows.map((row) => (
                      <tr
                        key={row.lineNumber}
                        className={
                          row.status === 'new'
                            ? 'bg-white dark:bg-slate-900'
                            : row.status === 'invalid'
                              ? 'bg-rose-50/60 dark:bg-rose-950/20'
                              : 'bg-amber-50/60 dark:bg-amber-950/20'
                        }
                      >
                        <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {row.expression || '-'}
                        </td>
                        <td className="px-3.5 py-2 text-slate-600 dark:text-slate-300">
                          {row.meaning || '-'}
                        </td>
                        <td className="hidden px-3.5 py-2 text-slate-500 dark:text-slate-400 sm:table-cell">
                          {row.nuance || '-'}
                        </td>
                        <td className="px-3.5 py-2 text-right">
                          {row.status === 'new' && (
                            <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/70">
                              신규 등록
                            </span>
                          )}
                          {row.status === 'duplicate_db' && (
                            <span className="inline-flex items-center rounded-full bg-amber-100/80 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-300/80 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800/70">
                              ⚠️ 중복 (기존 뜻: {row.existingMeaning})
                            </span>
                          )}
                          {row.status === 'duplicate_input' && (
                            <span className="inline-flex items-center rounded-full bg-orange-100/80 px-2 py-0.5 text-[11px] font-semibold text-orange-800 ring-1 ring-inset ring-orange-300/80 dark:bg-orange-950/70 dark:text-orange-300 dark:ring-orange-800/70">
                              ⚠️ 입력 내 중복
                            </span>
                          )}
                          {row.status === 'invalid' && (
                            <span className="inline-flex items-center rounded-full bg-rose-100/80 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800/70">
                              형식 오류
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {bulkError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span className="break-words">{bulkError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2.5">
            {bulkText && (
              <button
                type="button"
                onClick={() => {
                  setBulkText('');
                  setBulkError(null);
                }}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                비우기
              </button>
            )}
            <button
              type="button"
              disabled={newBulkRows.length + duplicateBulkCount === 0 || isBulkSubmitting}
              onClick={() => void handleBulkSubmit()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {isBulkSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  등록 중...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  {newBulkRows.length > 0
                    ? `${newBulkRows.length}개 신규 표현 일괄 등록`
                    : '일괄 등록하기'}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
