-- 自己管理ポータル: Versant（Speaking & Listening）の模擬テストと結果の履歴
-- 0001〜0004 を実行済みのデータベースに、SQL Editor で実行する。既存のデータは消えない。

-- 模擬テスト1回分（本番通し、またはパート別練習）
create table versant_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mode text not null check (mode in ('full', 'part')),
  part text check (part in ('S', 'A', 'B', 'C', 'D', 'E', 'F')),
  status text not null default 'in_progress' check (status in ('in_progress', 'scored', 'failed')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  -- 目安スコア（GSE 10〜90）。パート別練習では null
  overall smallint check (overall between 10 and 90),
  speaking smallint check (speaking between 10 and 90),
  listening smallint check (listening between 10 and 90),
  manner smallint check (manner between 10 and 90),
  -- パートごとの正答率など（0〜1）
  part_scores jsonb not null default '{}',
  -- 話す速さ・間などのまとめ
  metrics jsonb not null default '{}',
  -- 全体のフィードバック（日本語）
  feedback jsonb not null default '{}',
  attendance_record_id uuid references attendance_records (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index versant_tests_started_idx on versant_tests (user_id, started_at desc);

-- 1問ごとの問題・文字起こし・採点・フィードバック（録音は保存しない）
create table versant_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  test_id uuid not null references versant_tests (id) on delete cascade,
  part text not null check (part in ('S', 'A', 'B', 'C', 'D', 'E', 'F')),
  seq smallint not null,
  prompt jsonb not null,
  expected jsonb not null default '{}',
  transcript text not null default '',
  metrics jsonb not null default '{}',
  score numeric(4, 3) check (score between 0 and 1),
  feedback jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (test_id, part, seq)
);
create index versant_items_test_idx on versant_items (test_id, part, seq);

do $$
declare
  t text;
begin
  foreach t in array array['versant_tests', 'versant_items']
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy own_rows on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', t);
  end loop;
end;
$$;
