import { createSampleVocabItems } from '../data/sampleVocab';
import { supabase } from '../lib/supabase';
import {
  DailyStats,
  DEFAULT_VOCAB_TYPE,
  NewVocabInput,
  VocabExample,
  VocabItem,
  VocabType,
} from '../types/vocab';
import { getTodayDateString } from '../utils/date';
import { generateQuizSentence } from '../utils/diff';

const LEGACY_VOCAB_STORAGE_KEY = 'daily-vocab-srs:items:v1';
const LEGACY_INITIALIZED_KEY = 'daily-vocab-srs:initialized:v1';
const LEGACY_STATS_STORAGE_KEY = 'daily-vocab-srs:daily-stats:v1';

interface VocabItemRow {
  id: string;
  user_id: string;
  type: string;
  expression: string;
  meaning: string;
  nuance: string;
  examples: unknown;
  quiz_sentence: string;
  created_at: string;
  interval: number;
  repetition: number;
  ease_factor: number;
  next_review_date: string;
}

export interface LocalMigrationResult {
  importedCount: number;
  skippedCount: number;
  importedItems: VocabItem[];
}

export interface VocabStorageAdapter {
  getAll(): Promise<VocabItem[]>;
  addItem(input: NewVocabInput): Promise<VocabItem>;
  bulkAddItems(inputs: NewVocabInput[]): Promise<VocabItem[]>;
  updateItem(item: VocabItem): Promise<VocabItem>;
  deleteItem(id: string): Promise<void>;
  forceReviewToday(id: string): Promise<VocabItem | null>;
  getTodayStats(): Promise<DailyStats>;
  incrementTodayReviewed(): Promise<DailyStats>;
  seedSampleData(): Promise<VocabItem[]>;
  getLocalBackupItems(): VocabItem[];
  clearLocalBackupItems(): void;
  migrateLocalItemsToCloud(localItems: VocabItem[]): Promise<LocalMigrationResult>;
}

interface SupabaseErrorLike {
  message?: string;
  code?: string;
  details?: string | null;
  hint?: string | null;
  status?: number;
}

function formatSupabaseError(error: SupabaseErrorLike | null | undefined): string {
  if (!error) return '알 수 없는 오류';
  const parts: string[] = [];
  if (error.code) {
    parts.push(`[${error.code}]`);
  }
  if (error.message) {
    parts.push(error.message);
  }
  if (error.details && error.details !== error.message) {
    parts.push(`(${error.details})`);
  }
  if (error.hint) {
    parts.push(`Hint: ${error.hint}`);
  }
  return parts.length > 0 ? parts.join(' ') : '알 수 없는 오류';
}

function throwSupabaseError(
  context: string,
  userPrefix: string,
  error: SupabaseErrorLike | null | undefined,
  extra?: Record<string, unknown>
): never {
  console.error(`[storageService:${context}] Supabase error:`, {
    code: error?.code ?? null,
    message: error?.message ?? null,
    details: error?.details ?? null,
    hint: error?.hint ?? null,
    status: error?.status ?? null,
    raw: error,
    ...extra,
  });
  throw new Error(`${userPrefix}: ${formatSupabaseError(error)}`);
}

function normalizeExpressionKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function sanitizeType(value: unknown): VocabType {
  if (value === 'word' || value === 'phrasal_verb' || value === 'idiom_phrase') {
    return value;
  }
  return DEFAULT_VOCAB_TYPE;
}

function sanitizeDateString(value: unknown): string {
  if (typeof value === 'string') {
    const candidate = value.trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
      return candidate;
    }
  }
  return getTodayDateString();
}

function sanitizeNonNegativeInt(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.round(num));
}

function sanitizeEaseFactor(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 2.5;
  return Math.max(1.3, Number(num.toFixed(2)));
}

function sanitizeIsoTimestamp(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

function sanitizeExamples(raw: unknown): VocabExample[] {
  const arr = Array.isArray(raw) ? raw : [];
  return [
    {
      en: String((arr[0] as Partial<VocabExample> | undefined)?.en ?? '').trim(),
      ko: String((arr[0] as Partial<VocabExample> | undefined)?.ko ?? '').trim(),
    },
    {
      en: String((arr[1] as Partial<VocabExample> | undefined)?.en ?? '').trim(),
      ko: String((arr[1] as Partial<VocabExample> | undefined)?.ko ?? '').trim(),
    },
  ];
}

function mapRowToVocabItem(row: VocabItemRow): VocabItem {
  return {
    id: row.id,
    type: sanitizeType(row.type),
    expression: row.expression,
    meaning: row.meaning,
    nuance: row.nuance ?? '',
    examples: sanitizeExamples(row.examples),
    quizSentence: row.quiz_sentence ?? '',
    createdAt: row.created_at,
    interval: Number(row.interval ?? 0),
    repetition: Number(row.repetition ?? 0),
    easeFactor: Number(row.ease_factor ?? 2.5),
    nextReviewDate: String(row.next_review_date).slice(0, 10),
  };
}

function buildInsertPayload(input: NewVocabInput, userId: string) {
  const expression = String(input.expression ?? '').trim();
  const meaning = String(input.meaning ?? '').trim();
  const nuance = String(input.nuance ?? '').trim();
  const examples = sanitizeExamples(input.examples);
  const rawQuizSentence = String(input.quizSentence ?? '').trim();
  const quizSentence = rawQuizSentence
    ? rawQuizSentence
    : generateQuizSentence(expression, examples[0]?.en || examples[1]?.en);

  return {
    user_id: userId,
    type: sanitizeType(input.type),
    expression,
    meaning,
    nuance,
    examples,
    quiz_sentence: quizSentence,
    interval: 0,
    repetition: 0,
    ease_factor: 2.5,
    next_review_date: getTodayDateString(),
  };
}

function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase가 설정되지 않았습니다. 환경변수(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)를 확인해 주세요.'
    );
  }
  return supabase;
}

async function requireUserId(): Promise<string> {
  const client = requireSupabase();

  const {
    data: { session },
    error: sessionError,
  } = await client.auth.getSession();

  if (sessionError) {
    console.error('[storageService:requireUserId] getSession error:', sessionError);
  }

  if (session?.user?.id) {
    return session.user.id;
  }

  const {
    data: { user },
    error: userError,
  } = await client.auth.getUser();

  if (userError || !user) {
    const authError = userError ?? sessionError;
    console.error('[storageService:requireUserId] Auth error:', authError);
    if (authError) {
      throw new Error(`인증 상태를 확인할 수 없습니다. 다시 로그인해 주세요: ${formatSupabaseError(authError)}`);
    }
    throw new Error('로그인이 필요합니다. 이메일 계정으로 다시 로그인해 주세요.');
  }

  return user.id;
}

class SupabaseVocabService implements VocabStorageAdapter {
  async getAll(): Promise<VocabItem[]> {
    const client = requireSupabase();
    const userId = await requireUserId();

    const { data, error } = await client
      .from('vocab_items')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throwSupabaseError('getAll', '표현 목록을 불러오지 못했습니다', error, { userId });
    }

    return ((data ?? []) as VocabItemRow[]).map(mapRowToVocabItem);
  }

  async addItem(input: NewVocabInput): Promise<VocabItem> {
    const client = requireSupabase();
    const userId = await requireUserId();

    const payload = buildInsertPayload(input, userId);
    if (!payload.expression || !payload.meaning) {
      throw new Error('영어 표현과 한글 뜻은 필수 입력 항목입니다.');
    }

    const { data, error } = await client
      .from('vocab_items')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      throwSupabaseError('addItem', '표현을 저장하지 못했습니다', error, { payload });
    }

    if (!data) {
      throwSupabaseError(
        'addItem',
        '표현을 저장하지 못했습니다',
        {
          code: 'EMPTY_RESPONSE',
          message: '저장 결과를 반환받지 못했습니다. (Supabase RLS 정책을 확인해 주세요.)',
        },
        { payload }
      );
    }

    return mapRowToVocabItem(data as VocabItemRow);
  }

  async bulkAddItems(inputs: NewVocabInput[]): Promise<VocabItem[]> {
    if (inputs.length === 0) return [];
    const client = requireSupabase();
    const userId = await requireUserId();

    const payloads = inputs
      .map((input) => buildInsertPayload(input, userId))
      .filter((payload) => payload.expression.length > 0 && payload.meaning.length > 0);

    if (payloads.length === 0) {
      throw new Error('등록할 유효한 표현이 없습니다. 영어 표현과 한글 뜻을 확인해 주세요.');
    }

    const { data, error } = await client.from('vocab_items').insert(payloads).select('*');

    if (error) {
      throwSupabaseError('bulkAddItems', '일괄 등록에 실패했습니다', error, {
        count: payloads.length,
        samplePayload: payloads[0],
      });
    }

    if (!data || data.length === 0) {
      throwSupabaseError(
        'bulkAddItems',
        '일괄 등록에 실패했습니다',
        {
          code: 'EMPTY_RESPONSE',
          message: '저장 결과를 반환받지 못했습니다. (Supabase RLS 정책을 확인해 주세요.)',
        },
        { count: payloads.length }
      );
    }

    return (data as VocabItemRow[]).map(mapRowToVocabItem);
  }

  async updateItem(item: VocabItem): Promise<VocabItem> {
    const client = requireSupabase();
    const userId = await requireUserId();

    const examples = sanitizeExamples(item.examples);
    const expression = String(item.expression ?? '').trim();
    const meaning = String(item.meaning ?? '').trim();
    const updatePayload = {
      type: sanitizeType(item.type),
      expression,
      meaning,
      nuance: String(item.nuance ?? '').trim(),
      examples,
      quiz_sentence:
        String(item.quizSentence ?? '').trim() ||
        generateQuizSentence(expression, examples[0]?.en || examples[1]?.en),
      interval: sanitizeNonNegativeInt(item.interval, 0),
      repetition: sanitizeNonNegativeInt(item.repetition, 0),
      ease_factor: sanitizeEaseFactor(item.easeFactor),
      next_review_date: sanitizeDateString(item.nextReviewDate),
    };

    const { data, error } = await client
      .from('vocab_items')
      .update(updatePayload)
      .eq('id', item.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error) {
      throwSupabaseError('updateItem', '표현을 수정하지 못했습니다', error, {
        id: item.id,
        updatePayload,
      });
    }

    if (!data) {
      throwSupabaseError(
        'updateItem',
        '표현을 수정하지 못했습니다',
        {
          code: 'EMPTY_RESPONSE',
          message: '수정 결과를 반환받지 못했습니다.',
        },
        { id: item.id }
      );
    }

    return mapRowToVocabItem(data as VocabItemRow);
  }

  async deleteItem(id: string): Promise<void> {
    const client = requireSupabase();
    const userId = await requireUserId();

    const { error } = await client
      .from('vocab_items')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) {
      throwSupabaseError('deleteItem', '표현을 삭제하지 못했습니다', error, { id });
    }
  }

  async forceReviewToday(id: string): Promise<VocabItem | null> {
    const client = requireSupabase();
    const userId = await requireUserId();
    const today = getTodayDateString();

    const { data, error } = await client
      .from('vocab_items')
      .update({ next_review_date: today })
      .eq('id', id)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();

    if (error) {
      throwSupabaseError('forceReviewToday', '복습 일정을 초기화하지 못했습니다', error, { id });
    }

    return data ? mapRowToVocabItem(data as VocabItemRow) : null;
  }

  async getTodayStats(): Promise<DailyStats> {
    const today = getTodayDateString();
    const client = requireSupabase();
    const userId = await requireUserId();

    const { data, error } = await client
      .from('daily_review_stats')
      .select('review_date, reviewed_count')
      .eq('user_id', userId)
      .eq('review_date', today)
      .maybeSingle();

    if (error) {
      console.error('[storageService:getTodayStats] Supabase error:', error);
      return { date: today, reviewedCount: 0 };
    }

    if (!data) {
      return { date: today, reviewedCount: 0 };
    }

    return {
      date: String(data.review_date).slice(0, 10),
      reviewedCount: Number(data.reviewed_count ?? 0),
    };
  }

  async incrementTodayReviewed(): Promise<DailyStats> {
    const today = getTodayDateString();
    const client = requireSupabase();
    const userId = await requireUserId();

    const current = await this.getTodayStats();
    const nextCount = current.reviewedCount + 1;

    const { error } = await client.from('daily_review_stats').upsert(
      {
        user_id: userId,
        review_date: today,
        reviewed_count: nextCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,review_date' }
    );

    if (error) {
      console.error('[storageService:incrementTodayReviewed] Supabase error:', error);
      // Non-blocking fallback so review flow continues smoothly even if stats table is unavailable
      return { date: today, reviewedCount: nextCount };
    }

    return { date: today, reviewedCount: nextCount };
  }

  async seedSampleData(): Promise<VocabItem[]> {
    const samples = createSampleVocabItems();
    const inputs: NewVocabInput[] = samples.map((s) => ({
      type: s.type,
      expression: s.expression,
      meaning: s.meaning,
      nuance: s.nuance,
      examples: s.examples,
      quizSentence: s.quizSentence,
    }));
    return this.bulkAddItems(inputs);
  }

  /**
   * Reads legacy localStorage items left over from before Supabase migration.
   */
  getLocalBackupItems(): VocabItem[] {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LEGACY_VOCAB_STORAGE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return (parsed as VocabItem[]).filter(
        (item) => item && typeof item.expression === 'string' && item.expression.trim().length > 0
      );
    } catch {
      return [];
    }
  }

  clearLocalBackupItems(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(LEGACY_VOCAB_STORAGE_KEY);
    localStorage.removeItem(LEGACY_INITIALIZED_KEY);
    localStorage.removeItem(LEGACY_STATS_STORAGE_KEY);
  }

  /**
   * Uploads legacy localStorage vocab items into Supabase while skipping expressions
   * that already exist in the user's cloud library, preserving SRS progress fields.
   */
  async migrateLocalItemsToCloud(localItems: VocabItem[]): Promise<LocalMigrationResult> {
    if (localItems.length === 0) {
      return { importedCount: 0, skippedCount: 0, importedItems: [] };
    }

    const client = requireSupabase();
    const userId = await requireUserId();
    const existingCloudItems = await this.getAll();
    const existingKeys = new Set(
      existingCloudItems.map((item) => normalizeExpressionKey(item.expression))
    );

    const payloads: Array<Record<string, unknown>> = [];
    let skippedCount = 0;

    for (const item of localItems) {
      const key = normalizeExpressionKey(item.expression);
      if (!key || existingKeys.has(key)) {
        skippedCount += 1;
        continue;
      }
      existingKeys.add(key);

      const examples = sanitizeExamples(item.examples);
      const quizSentence = item.quizSentence?.trim()
        ? item.quizSentence.trim()
        : generateQuizSentence(item.expression, examples[0]?.en);

      payloads.push({
        user_id: userId,
        type: sanitizeType(item.type),
        expression: item.expression.trim(),
        meaning: String(item.meaning ?? '').trim(),
        nuance: String(item.nuance ?? '').trim(),
        examples,
        quiz_sentence: quizSentence,
        created_at: sanitizeIsoTimestamp(item.createdAt),
        interval: sanitizeNonNegativeInt(item.interval, 0),
        repetition: sanitizeNonNegativeInt(item.repetition, 0),
        ease_factor: sanitizeEaseFactor(item.easeFactor),
        next_review_date: sanitizeDateString(item.nextReviewDate),
      });
    }

    let importedItems: VocabItem[] = [];
    if (payloads.length > 0) {
      const { data, error } = await client.from('vocab_items').insert(payloads).select('*');
      if (error) {
        throwSupabaseError(
          'migrateLocalItemsToCloud',
          '로컬 데이터 클라우드 업로드에 실패했습니다',
          error,
          { count: payloads.length }
        );
      }
      importedItems = ((data ?? []) as VocabItemRow[]).map(mapRowToVocabItem);
    }

    this.clearLocalBackupItems();

    return {
      importedCount: importedItems.length,
      skippedCount,
      importedItems,
    };
  }
}

export const storageService: VocabStorageAdapter = new SupabaseVocabService();
