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

function normalizeExpressionKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function sanitizeType(value: unknown): VocabType {
  if (value === 'word' || value === 'phrasal_verb' || value === 'idiom_phrase') {
    return value;
  }
  return DEFAULT_VOCAB_TYPE;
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
  const examples = sanitizeExamples(input.examples);
  const quizSentence = input.quizSentence.trim()
    ? input.quizSentence.trim()
    : generateQuizSentence(input.expression, examples[0]?.en);

  return {
    user_id: userId,
    type: input.type ?? DEFAULT_VOCAB_TYPE,
    expression: input.expression.trim(),
    meaning: input.meaning.trim(),
    nuance: input.nuance.trim(),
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
      'Supabase가 설정되지 않았습니다. .env 파일에 VITE_SUPABASE_URL과 VITE_SUPABASE_ANON_KEY를 입력해 주세요.'
    );
  }
  return supabase;
}

async function requireUserId(): Promise<string> {
  const client = requireSupabase();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();
  if (error || !user) {
    throw new Error('로그인이 필요합니다. Google 계정으로 로그인해 주세요.');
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
      throw new Error(`표현 목록을 불러오지 못했습니다: ${error.message}`);
    }

    return ((data ?? []) as VocabItemRow[]).map(mapRowToVocabItem);
  }

  async addItem(input: NewVocabInput): Promise<VocabItem> {
    const client = requireSupabase();
    const userId = await requireUserId();

    const payload = buildInsertPayload(input, userId);
    const { data, error } = await client
      .from('vocab_items')
      .insert(payload)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`표현을 저장하지 못했습니다: ${error?.message ?? '알 수 없는 오류'}`);
    }

    return mapRowToVocabItem(data as VocabItemRow);
  }

  async bulkAddItems(inputs: NewVocabInput[]): Promise<VocabItem[]> {
    if (inputs.length === 0) return [];
    const client = requireSupabase();
    const userId = await requireUserId();

    const payloads = inputs.map((input) => buildInsertPayload(input, userId));
    const { data, error } = await client.from('vocab_items').insert(payloads).select('*');

    if (error) {
      throw new Error(`일괄 등록에 실패했습니다: ${error.message}`);
    }

    return ((data ?? []) as VocabItemRow[]).map(mapRowToVocabItem);
  }

  async updateItem(item: VocabItem): Promise<VocabItem> {
    const client = requireSupabase();
    const userId = await requireUserId();

    const examples = sanitizeExamples(item.examples);
    const { data, error } = await client
      .from('vocab_items')
      .update({
        type: item.type,
        expression: item.expression.trim(),
        meaning: item.meaning.trim(),
        nuance: item.nuance.trim(),
        examples,
        quiz_sentence: item.quizSentence.trim(),
        interval: item.interval,
        repetition: item.repetition,
        ease_factor: item.easeFactor,
        next_review_date: item.nextReviewDate,
      })
      .eq('id', item.id)
      .eq('user_id', userId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`표현을 수정하지 못했습니다: ${error?.message ?? '알 수 없는 오류'}`);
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
      throw new Error(`표현을 삭제하지 못했습니다: ${error.message}`);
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
      throw new Error(`복습 일정을 초기화하지 못했습니다: ${error.message}`);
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

    if (error || !data) {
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
        meaning: (item.meaning ?? '').trim(),
        nuance: (item.nuance ?? '').trim(),
        examples,
        quiz_sentence: quizSentence,
        created_at: item.createdAt || new Date().toISOString(),
        interval: Math.max(0, Number(item.interval ?? 0)),
        repetition: Math.max(0, Number(item.repetition ?? 0)),
        ease_factor: Math.max(1.3, Number(item.easeFactor ?? 2.5)),
        next_review_date: item.nextReviewDate?.slice(0, 10) || getTodayDateString(),
      });
    }

    let importedItems: VocabItem[] = [];
    if (payloads.length > 0) {
      const { data, error } = await client.from('vocab_items').insert(payloads).select('*');
      if (error) {
        throw new Error(`로컬 데이터 클라우드 업로드에 실패했습니다: ${error.message}`);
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
