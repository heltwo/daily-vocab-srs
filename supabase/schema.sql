-- ============================================================================
-- Daily Vocab SRS - Supabase PostgreSQL Schema & Row Level Security (RLS)
-- Supabase Dashboard > SQL Editor 에 전체 내용을 붙여넣고 실행하세요.
-- ============================================================================

-- UUID 생성 확장 (Supabase 기본 활성화되어 있으나 안전하게 선언)
create extension if not exists pgcrypto;

-- 1. 학습 표현 테이블 (vocab_items)
create table if not exists public.vocab_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  type text not null default 'idiom_phrase'
    check (type in ('word', 'phrasal_verb', 'idiom_phrase')),
  expression text not null,
  meaning text not null,
  nuance text not null default '',
  examples jsonb not null default '[]'::jsonb,
  quiz_sentence text not null default '',
  created_at timestamptz not null default now(),
  interval integer not null default 0 check (interval >= 0),
  repetition integer not null default 0 check (repetition >= 0),
  ease_factor double precision not null default 2.5 check (ease_factor >= 1.3),
  next_review_date date not null default current_date
);

-- 조회 성능 향상을 위한 인덱스
create index if not exists idx_vocab_items_user_review_date
  on public.vocab_items (user_id, next_review_date);

create index if not exists idx_vocab_items_user_created_at
  on public.vocab_items (user_id, created_at desc);

-- RLS 활성화 (본인 user_id 데이터만 접근 가능)
alter table public.vocab_items enable row level security;

drop policy if exists "Users can view their own vocab_items" on public.vocab_items;
create policy "Users can view their own vocab_items"
  on public.vocab_items
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own vocab_items" on public.vocab_items;
create policy "Users can insert their own vocab_items"
  on public.vocab_items
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own vocab_items" on public.vocab_items;
create policy "Users can update their own vocab_items"
  on public.vocab_items
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own vocab_items" on public.vocab_items;
create policy "Users can delete their own vocab_items"
  on public.vocab_items
  for delete
  using (auth.uid() = user_id);

-- 2. 일일 복습 통계 테이블 (daily_review_stats)
create table if not exists public.daily_review_stats (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  review_date date not null,
  reviewed_count integer not null default 0 check (reviewed_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, review_date)
);

alter table public.daily_review_stats enable row level security;

drop policy if exists "Users can view their own daily_review_stats" on public.daily_review_stats;
create policy "Users can view their own daily_review_stats"
  on public.daily_review_stats
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own daily_review_stats" on public.daily_review_stats;
create policy "Users can insert their own daily_review_stats"
  on public.daily_review_stats
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own daily_review_stats" on public.daily_review_stats;
create policy "Users can update their own daily_review_stats"
  on public.daily_review_stats
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own daily_review_stats" on public.daily_review_stats;
create policy "Users can delete their own daily_review_stats"
  on public.daily_review_stats
  for delete
  using (auth.uid() = user_id);
