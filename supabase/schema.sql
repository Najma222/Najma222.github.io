-- Starfall Lantern Garden: projects database, owner-only admin, image storage.
-- Run once in the Supabase SQL editor (Dashboard -> SQL Editor -> New query).
-- Security model:
--   * anon (public visitors) can SELECT only rows with published = true
--   * only users listed in portfolio_admins can see drafts and INSERT / UPDATE / DELETE
--   * portfolio_admins itself is not readable or writable through the API at all
--     (no policies); you add yourself once from this SQL editor
--   * nothing here trusts the browser: every rule is enforced by Postgres RLS

-- 1. Who may manage the portfolio ------------------------------------------------
create table if not exists public.portfolio_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.portfolio_admins enable row level security;
-- (intentionally no policies: invisible to anon and authenticated API calls)

create or replace function public.is_portfolio_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.portfolio_admins where user_id = auth.uid());
$$;
revoke all on function public.is_portfolio_admin() from public;
grant execute on function public.is_portfolio_admin() to anon, authenticated;

-- 2. Projects --------------------------------------------------------------------
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,60}$'),
  title       text not null check (char_length(title) between 1 and 120),
  tagline     text check (char_length(tagline) <= 200),
  description text check (char_length(description) <= 2000),
  category    text check (char_length(category) <= 60),
  tech        text[] not null default '{}',
  tier        text not null default 'supporting' check (tier in ('flagship', 'supporting', 'experiment')),
  status      text not null default 'repo-only' check (status in ('live', 'repo-only', 'in-progress', 'planned')),
  color       text not null default 'gold' check (color in ('gold', 'cyan', 'violet')),
  repo_url    text check (repo_url is null or repo_url ~ '^https://'),
  demo_url    text check (demo_url is null or demo_url ~ '^https://'),
  image_url   text check (image_url is null or image_url ~ '^https://'),
  note        text check (char_length(note) <= 200),
  sort_order  integer not null default 0,
  published   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

alter table public.projects enable row level security;

drop policy if exists "projects: public reads published" on public.projects;
create policy "projects: public reads published" on public.projects
  for select to anon, authenticated
  using (published or public.is_portfolio_admin());

drop policy if exists "projects: admin inserts" on public.projects;
create policy "projects: admin inserts" on public.projects
  for insert to authenticated
  with check (public.is_portfolio_admin());

drop policy if exists "projects: admin updates" on public.projects;
create policy "projects: admin updates" on public.projects
  for update to authenticated
  using (public.is_portfolio_admin())
  with check (public.is_portfolio_admin());

drop policy if exists "projects: admin deletes" on public.projects;
create policy "projects: admin deletes" on public.projects
  for delete to authenticated
  using (public.is_portfolio_admin());

-- 3. Project images (Storage) ------------------------------------------------------
-- Public read (the images appear on the public site); only admins can write.
insert into storage.buckets (id, name, public)
values ('project-images', 'project-images', true)
on conflict (id) do update set public = true;

drop policy if exists "project-images: admin uploads" on storage.objects;
create policy "project-images: admin uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'project-images' and public.is_portfolio_admin());

drop policy if exists "project-images: admin updates" on storage.objects;
create policy "project-images: admin updates" on storage.objects
  for update to authenticated
  using (bucket_id = 'project-images' and public.is_portfolio_admin());

drop policy if exists "project-images: admin deletes" on storage.objects;
create policy "project-images: admin deletes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'project-images' and public.is_portfolio_admin());

-- 4. Make yourself the owner (run AFTER creating your user in Authentication -> Users)
-- insert into public.portfolio_admins (user_id)
--   select id from auth.users where email = 'YOUR-OWNER-EMAIL' ;
