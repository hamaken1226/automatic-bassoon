-- 自己管理ポータル: 公演の流れ（ステップ）・使われたギミック・伏線
-- 0001〜0003 を実行済みのデータベースに、SQL Editor で実行する。既存のデータは消えない。

-- ステップ（公演の流れを順番に）
create table nazo_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  performance_id uuid not null references nazo_performances (id) on delete cascade,
  sort_order integer not null default 0,
  kind text not null default 'small' check (kind in ('intro', 'small', 'middle', 'big', 'ending', 'other')),
  title text not null default '',
  memo text not null default '',
  answer text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index nazo_steps_performance_idx on nazo_steps (performance_id, sort_order);

-- ステップで使われたギミック（ギミックタブの項目とつなぐ）
create table nazo_step_gimmicks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  step_id uuid not null references nazo_steps (id) on delete cascade,
  gimmick_id uuid not null references nazo_gimmicks (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (step_id, gimmick_id)
);
create index nazo_step_gimmicks_gimmick_idx on nazo_step_gimmicks (gimmick_id);

-- 伏線（何が伏線だったか）
create table nazo_foreshadows (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  performance_id uuid not null references nazo_performances (id) on delete cascade,
  sort_order integer not null default 0,
  title text not null,
  memo text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index nazo_foreshadows_performance_idx on nazo_foreshadows (performance_id, sort_order);

-- 伏線が張られた（plant）／回収された（payoff）ステップ。どちらも複数可
create table nazo_foreshadow_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  foreshadow_id uuid not null references nazo_foreshadows (id) on delete cascade,
  step_id uuid not null references nazo_steps (id) on delete cascade,
  role text not null check (role in ('plant', 'payoff')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (foreshadow_id, step_id, role)
);
create index nazo_foreshadow_steps_step_idx on nazo_foreshadow_steps (step_id);

do $$
declare
  t text;
begin
  foreach t in array array['nazo_steps', 'nazo_step_gimmicks', 'nazo_foreshadows', 'nazo_foreshadow_steps']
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
