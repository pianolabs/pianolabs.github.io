-- PianoLabs database schema

-- Profielen (1 per account)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  play_mode text not null default 'keyboard' check (play_mode in ('keyboard','microphone')),
  sound_on boolean not null default true,
  is_admin boolean not null default false,
  streak int not null default 0,
  last_practice date,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email,'@',1)));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- Bladmuziek / stukken
create table if not exists public.pieces (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  composer text not null default '',
  level text not null check (level in ('beginner','makkelijk','gemiddeld','gevorderd')),
  description text not null default '',
  sheet_path text,
  youtube_id text,
  tutorial jsonb not null default '[]'::jsonb,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

-- Lessen
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  level text not null check (level in ('beginner','makkelijk','gemiddeld','gevorderd')),
  order_index int not null default 0,
  intro text not null default '',
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Voortgang per les of stuk
create table if not exists public.progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('lesson','piece')),
  item_id uuid not null,
  status text not null default 'started' check (status in ('started','done')),
  step int not null default 0,
  best_score int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

-- Oefensessies (minuten en streak)
create table if not exists public.practice_sessions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text check (item_type in ('lesson','piece')),
  item_id uuid,
  seconds int not null default 0 check (seconds >= 0),
  created_at timestamptz not null default now()
);

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.pieces enable row level security;
alter table public.lessons enable row level security;
alter table public.progress enable row level security;
alter table public.practice_sessions enable row level security;

drop policy if exists "own profile read" on public.profiles;
create policy "own profile read" on public.profiles for select using (auth.uid() = id);
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "pieces read" on public.pieces;
create policy "pieces read" on public.pieces for select using (published or public.is_admin());
drop policy if exists "pieces admin" on public.pieces;
create policy "pieces admin" on public.pieces for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "lessons read" on public.lessons;
create policy "lessons read" on public.lessons for select using (true);
drop policy if exists "lessons admin" on public.lessons;
create policy "lessons admin" on public.lessons for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "own progress" on public.progress;
create policy "own progress" on public.progress for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own sessions" on public.practice_sessions;
create policy "own sessions" on public.practice_sessions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant usage on schema public to anon, authenticated;
grant select on public.pieces, public.lessons to anon, authenticated;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, play_mode, sound_on, streak, last_practice) on public.profiles to authenticated;
grant insert, update, delete on public.pieces, public.lessons to authenticated;
grant select, insert, update, delete on public.progress, public.practice_sessions to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Opslag voor bladmuziek (PDF / afbeeldingen)
insert into storage.buckets (id, name, public) values ('sheets','sheets', true)
on conflict (id) do nothing;

drop policy if exists "sheets read" on storage.objects;
create policy "sheets read" on storage.objects for select using (bucket_id = 'sheets');
drop policy if exists "sheets admin write" on storage.objects;
create policy "sheets admin write" on storage.objects for insert with check (bucket_id = 'sheets' and public.is_admin());
drop policy if exists "sheets admin update" on storage.objects;
create policy "sheets admin update" on storage.objects for update using (bucket_id = 'sheets' and public.is_admin());
drop policy if exists "sheets admin delete" on storage.objects;
create policy "sheets admin delete" on storage.objects for delete using (bucket_id = 'sheets' and public.is_admin());

-- Uitbreiding december 2026: persoonlijke instellingen
alter table public.profiles
  add column if not exists color text not null default '#FFC21A',
  add column if not exists daily_goal int not null default 10 check (daily_goal between 1 and 120),
  add column if not exists piano_sound text not null default 'grand' check (piano_sound in ('grand','electric','toy')),
  add column if not exists bas_voice boolean not null default false,
  add column if not exists finger_colors boolean not null default true;
grant update (display_name, play_mode, sound_on, streak, last_practice, color, daily_goal, piano_sound, bas_voice, finger_colors) on public.profiles to authenticated;
