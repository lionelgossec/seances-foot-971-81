-- Séances Foot : tables Supabase (à coller dans SQL Editor > New query > Run)
-- Chaque utilisateur ne voit que ses propres données (Row Level Security).

create table if not exists public.exercises (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.sessions (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  deleted boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists exercises_user_updated on public.exercises (user_id, updated_at);
create index if not exists sessions_user_updated on public.sessions (user_id, updated_at);

alter table public.exercises enable row level security;
alter table public.sessions enable row level security;
alter table public.settings enable row level security;

drop policy if exists "own exercises" on public.exercises;
create policy "own exercises" on public.exercises for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own sessions" on public.sessions;
create policy "own sessions" on public.sessions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own settings" on public.settings;
create policy "own settings" on public.settings for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Exercice ajouté depuis Claude (connecteur Supabase) : il arrive dans « À valider ».
-- Remplacer l'e-mail par celui utilisé pour se connecter à l'appli.
-- insert into public.exercises (id, user_id, data, updated_at)
-- select gen_random_uuid()::text, u.id, jsonb_build_object(
--   'nom', 'Nom de l''exercice', 'cat', 'Atelier', 'type', 'Technique', 'theme', 'Passe', 'duree', 10,
--   'joueurs', '4 à 10', 'mat', 'Plots, ballons', 'cons', 'Consignes…', 'var', 'Variante…',
--   'terrain', 'demi', 'statut', 'a_valider', 'source', 'https://…',
--   'sch', '[{"t":"j","x":30,"y":40,"c":"a"},{"t":"f","x1":32,"y1":40,"x2":50,"y2":22,"k":"passe"}]'::jsonb),
--   now()
-- from auth.users u where u.email = 'ton.email@exemple.fr';
