import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Edit3,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { VocabItem, VocabStatusFilter } from '../types/vocab';
import { formatRelativeReviewDate, isDueForReview } from '../utils/date';
import { generateQuizSentence } from '../utils/diff';
import { isTTSSupported, speakEnglish } from '../utils/tts';
import { StatusBadge, TypeBadge } from './TypeBadge';

interface LibraryTabProps {
  items: VocabItem[];
  initialSearchQuery?: string;
  todayReviewedCount: number;
  onUpdateItem: (item: VocabItem) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onForceReview: (id: string) => Promise<void>;
}

const STATUS_FILTERS: Array<{ id: VocabStatusFilter; label: string }> = [
  { id: 'all', label: '전체' },
  { id: 'due', label: '복습 필요' },
  { id: 'learning', label: '학습 중' },
  { id: 'mastered', label: '마스터' },
];

export function LibraryTab({
  items,
  initialSearchQuery = '',
  todayReviewedCount,
  onUpdateItem,
  onDeleteItem,
  onForceReview,
}: LibraryTabProps) {
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [statusFilter, setStatusFilter] = useState<VocabStatusFilter>('all');
  const [selectedItem, setSelectedItem] = useState<VocabItem | null>(null);

  useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  const ttsSupported = isTTSSupported();

  const stats = useMemo(() => {
    const total = items.length;
    const due = items.filter((item) => isDueForReview(item.nextReviewDate)).length;
    const mastered = items.filter((item) => item.interval >= 14).length;
    const learning = items.filter(
      (item) => !isDueForReview(item.nextReviewDate) && item.interval < 14
    ).length;
    return { total, due, mastered, learning };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'due' && !isDueForReview(item.nextReviewDate)) return false;
      if (statusFilter === 'mastered' && item.interval < 14) return false;
      if (
        statusFilter === 'learning' &&
        (isDueForReview(item.nextReviewDate) || item.interval >= 14)
      ) {
        return false;
      }

      if (q) {
        const matchExpr = item.expression.toLowerCase().includes(q);
        const matchMeaning = item.meaning.toLowerCase().includes(q);
        const matchNuance = item.nuance.toLowerCase().includes(q);
        if (!matchExpr && !matchMeaning && !matchNuance) return false;
      }

      return true;
    });
  }, [items, searchQuery, statusFilter]);

  return (
    <div className="mx-auto max-w-5xl space-y-6 animate-fade-slide">
      {/* Top 3 Summary Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              총 등록된 표현
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <BookOpen className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {stats.total}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              개 (오늘 복습 필요 {stats.due}개)
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              오늘 복습 완료
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {todayReviewedCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">회 완료</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              마스터 표현 (14일+)
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Award className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {stats.mastered}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              개 ({stats.total > 0 ? Math.round((stats.mastered / stats.total) * 100) : 0}%)
            </span>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="영어 표현, 한글 뜻, 뉘앙스 검색..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="검색어 지우기"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Status Filter */}
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === f.id
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-500'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vocab List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 p-12 text-center dark:border-slate-700 dark:bg-slate-900/50">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
            조건에 맞는 표현이 없습니다.
          </p>
          {(searchQuery || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="mt-3 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              필터 초기화
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredItems.map((item) => {
            const due = isDueForReview(item.nextReviewDate);
            return (
              <div
                key={item.id}
                onClick={() => setSelectedItem(item)}
                className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs transition hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700/80 sm:p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TypeBadge type={item.type} />
                      <StatusBadge item={item} />
                    </div>

                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => speakEnglish(item.expression)}
                          title="발음 듣기"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      )}
                      {!due && (
                        <button
                          type="button"
                          onClick={() => {
                            void onForceReview(item.id).catch(() => {});
                          }}
                          title="강제 복습 (오늘 날짜로 초기화)"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-amber-50 hover:text-amber-600 dark:hover:bg-amber-950/60 dark:hover:text-amber-300"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        title="상세 보기 및 수정"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <h3 className="mt-3 text-lg font-bold tracking-tight text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                    {item.expression}
                  </h3>
                  <p className="mt-0.5 text-sm font-medium text-slate-700 dark:text-slate-300">
                    {item.meaning}
                  </p>
                  {item.nuance && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {item.nuance}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800/80 dark:text-slate-500">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <CalendarClock className="h-3.5 w-3.5" />
                    {formatRelativeReviewDate(item.nextReviewDate)} ({item.nextReviewDate})
                  </span>
                  <span>
                    간격 {item.interval}일 · 연속 {item.repetition}회
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail & Edit Modal */}
      {selectedItem && (
        <VocabEditModal
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onSave={async (updated) => {
            await onUpdateItem(updated);
            setSelectedItem(null);
          }}
          onDelete={async (id) => {
            await onDeleteItem(id);
            setSelectedItem(null);
          }}
          onForceReview={async (id) => {
            await onForceReview(id);
            setSelectedItem(null);
          }}
        />
      )}
    </div>
  );
}

interface VocabEditModalProps {
  item: VocabItem;
  onClose: () => void;
  onSave: (updated: VocabItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onForceReview: (id: string) => Promise<void>;
}

function VocabEditModal({
  item,
  onClose,
  onSave,
  onDelete,
  onForceReview,
}: VocabEditModalProps) {
  const [expression, setExpression] = useState(item.expression);
  const [meaning, setMeaning] = useState(item.meaning);
  const [nuance, setNuance] = useState(item.nuance);
  const [ex1En, setEx1En] = useState(item.examples[0]?.en ?? '');
  const [ex1Ko, setEx1Ko] = useState(item.examples[0]?.ko ?? '');
  const [ex2En, setEx2En] = useState(item.examples[1]?.en ?? '');
  const [ex2Ko, setEx2Ko] = useState(item.examples[1]?.ko ?? '');
  const [quizSentence, setQuizSentence] = useState(item.quizSentence);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!expression.trim() || !meaning.trim()) return;
    setIsBusy(true);
    try {
      await onSave({
        ...item,
        expression: expression.trim(),
        meaning: meaning.trim(),
        nuance: nuance.trim(),
        examples: [
          { en: ex1En.trim(), ko: ex1Ko.trim() },
          { en: ex2En.trim(), ko: ex2Ko.trim() },
        ],
        quizSentence: quizSentence.trim()
          ? quizSentence.trim()
          : generateQuizSentence(expression, ex1En || ex2En),
      });
    } catch {
      // Error toast and console log are already handled by App.tsx
    } finally {
      setIsBusy(false);
    }
  };

  const handleModalDelete = async () => {
    setIsBusy(true);
    try {
      await onDelete(item.id);
    } catch {
      // Error toast and console log are already handled by App.tsx
    } finally {
      setIsBusy(false);
    }
  };

  const handleModalForceReview = async () => {
    setIsBusy(true);
    try {
      await onForceReview(item.id);
    } catch {
      // Error toast and console log are already handled by App.tsx
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-fade-slide"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-6 py-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              표현 상세 & 수정
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              다음 복습: {item.nextReviewDate} · 간격 {item.interval}일 · 연속 {item.repetition}회 · EF {item.easeFactor.toFixed(2)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                영어 표현
              </label>
              <input
                type="text"
                required
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                한글 뜻
              </label>
              <input
                type="text"
                required
                value={meaning}
                onChange={(e) => setMeaning(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              뉘앙스 & 메모
            </label>
            <textarea
              rows={2}
              value={nuance}
              onChange={(e) => setNuance(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="grid gap-3 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/40">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">예문 1</div>
            <input
              type="text"
              value={ex1En}
              onChange={(e) => setEx1En(e.target.value)}
              placeholder="영어 예문 1"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <input
              type="text"
              value={ex1Ko}
              onChange={(e) => setEx1Ko(e.target.value)}
              placeholder="한글 해석 1"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div className="grid gap-3 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/40">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">예문 2</div>
            <input
              type="text"
              value={ex2En}
              onChange={(e) => setEx2En(e.target.value)}
              placeholder="영어 예문 2"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <input
              type="text"
              value={ex2Ko}
              onChange={(e) => setEx2Ko(e.target.value)}
              placeholder="한글 해석 2"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              빈칸 퀴즈 문장
            </label>
            <input
              type="text"
              value={quizSentence}
              onChange={(e) => setQuizSentence(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
          </div>

          {/* Modal Footer Actions */}
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleModalForceReview()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                강제 복습 (오늘로 초기화)
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  삭제
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleModalDelete()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  정말 삭제할까요?
                </button>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:text-sm"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 sm:text-sm"
              >
                <Save className="h-4 w-4" />
                저장
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
