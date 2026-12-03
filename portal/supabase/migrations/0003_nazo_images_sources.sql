-- 自己管理ポータル: 謎解きメモの写真と出典元
-- 0001・0002 を実行済みのデータベースに、SQL Editor で実行する。既存のデータは消えない。

-- 小謎アイデアの写真（Storage の nazo-images に置いたファイルのパス）
alter table nazo_ideas add column image_path text;

-- 出典元（タグと同じように、作って選ぶ）
create table nazo_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);

create table nazo_idea_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  idea_id uuid not null references nazo_ideas (id) on delete cascade,
  source_id uuid not null references nazo_sources (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (idea_id, source_id)
);
create index nazo_idea_sources_source_idx on nazo_idea_sources (source_id);

do $$
declare
  t text;
begin
  foreach t in array array['nazo_sources', 'nazo_idea_sources']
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

-- 写真の置き場所（非公開。1枚5MBまで、画像だけ）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nazo-images', 'nazo-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- 自分のフォルダ（ユーザーIDの名前のフォルダ）のファイルだけ読み書きできる
create policy nazo_images_select on storage.objects for select to authenticated
  using (bucket_id = 'nazo-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy nazo_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'nazo-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy nazo_images_update on storage.objects for update to authenticated
  using (bucket_id = 'nazo-images' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'nazo-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy nazo_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'nazo-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
