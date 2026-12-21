-- Ennoia Cloud Sync Schema (PostgreSQL / Supabase)
-- Strict per-user Row Level Security (RLS): each authenticated user can only access their own rows.

create table if not exists public.ennoia_sections (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null default '',
  position bigint not null default 0,
  collapsed boolean not null default false,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_pages (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  parent_id text,
  title text not null default '',
  icon text not null default '',
  cover text not null default '',
  kind text not null default 'doc',
  props text not null default '{}',
  section_id text not null default '',
  position bigint not null default 0,
  favorite boolean not null default false,
  locked boolean not null default false,
  trashed boolean not null default false,
  created_at bigint not null default 0,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  page_id text not null,
  type text not null default 'paragraph',
  content text not null default '',
  checked boolean not null default false,
  depth bigint not null default 0,
  ref_id text,
  position bigint not null default 0,
  lang text not null default '',
  collapsed boolean not null default false,
  plain text not null default '',
  meta text not null default '',
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_page_comments (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  page_id text not null,
  author text not null default '',
  body text not null default '',
  resolved boolean not null default false,
  created_at bigint not null default 0,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_relation_types (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null default '',
  category text not null default 'umum',
  direction text not null default 'forward',
  line_style text not null default 'solid',
  color text not null default '#6366f1',
  position bigint not null default 0,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_relations (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  scope_id text not null default '__global__',
  source_id text not null,
  source_kind text not null default 'page',
  target_id text not null,
  target_kind text not null default 'page',
  type_id text not null,
  label text not null default '',
  direction text not null default '',
  created_at bigint not null default 0,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_map_cards (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  scope_id text not null default '__global__',
  title text not null default '',
  icon text not null default '',
  note text not null default '',
  status text not null default '',
  color text not null default '',
  x double precision not null default 0,
  y double precision not null default 0,
  width double precision not null default 220,
  created_at bigint not null default 0,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.ennoia_map_placements (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope_id text not null,
  node_id text not null,
  x double precision not null default 0,
  y double precision not null default 0,
  pinned boolean not null default false,
  updated_at bigint not null default 0,
  deleted boolean not null default false,
  primary key (user_id, scope_id, node_id)
);

create table if not exists public.ennoia_map_configs (
  user_id uuid not null references auth.users(id) on delete cascade,
  scope_id text not null,
  mode text not null default 'graph',
  category_filter text not null default 'all',
  show_auto_links boolean not null default true,
  show_hierarchy boolean not null default true,
  updated_at bigint not null default 0,
  primary key (user_id, scope_id)
);

-- Indexes for fast sync queries
create index if not exists idx_ennoia_pages_user_updated on public.ennoia_pages (user_id, updated_at desc);
create index if not exists idx_ennoia_blocks_user_page on public.ennoia_blocks (user_id, page_id);
create index if not exists idx_ennoia_comments_user_page on public.ennoia_page_comments (user_id, page_id);
create index if not exists idx_ennoia_relations_user_scope on public.ennoia_relations (user_id, scope_id);

-- Strict Row Level Security on all 9 sync tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'ennoia_sections',
    'ennoia_pages',
    'ennoia_blocks',
    'ennoia_page_comments',
    'ennoia_relation_types',
    'ennoia_relations',
    'ennoia_map_cards',
    'ennoia_map_placements',
    'ennoia_map_configs'
  ]
  loop
    execute format('revoke all on public.%I from anon', tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', tbl);
    execute format('alter table public.%I enable row level security', tbl);

    execute format('drop policy if exists "users_select_own" on public.%I', tbl);
    execute format('create policy "users_select_own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', tbl);

    execute format('drop policy if exists "users_insert_own" on public.%I', tbl);
    execute format('create policy "users_insert_own" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', tbl);

    execute format('drop policy if exists "users_update_own" on public.%I', tbl);
    execute format('create policy "users_update_own" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', tbl);

    execute format('drop policy if exists "users_delete_own" on public.%I', tbl);
    execute format('create policy "users_delete_own" on public.%I for delete to authenticated using ((select auth.uid()) = user_id)', tbl);
  end loop;
end $$;

-- Enable Supabase Realtime on ennoia_pages for instant cross-device sync
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ennoia_pages'
  ) then
    alter publication supabase_realtime add table public.ennoia_pages;
  end if;
end $$;
