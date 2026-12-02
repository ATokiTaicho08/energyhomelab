-- =============================================================================
-- ClimaWatt · Control Eléctrico A/C
-- Esquema completo para Supabase (PostgreSQL + Auth + Storage + RLS)
-- Cumple con buenas prácticas de Postgres/RLS (esquema privado, initplan caching).
-- =============================================================================

create extension if not exists "pgcrypto";

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- 1. Funciones utilitarias de timestamps
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Tabla de perfiles y roles (gestor | consultor)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'consultor' check (role in ('gestor', 'consultor')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Trigger automático al crear un usuario en auth.users (en esquema privado)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    'consultor'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create or replace trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_user();

drop function if exists public.handle_new_user();

-- Backfill seguro por si ya existían usuarios en auth.users antes de ejecutar el script
insert into public.profiles (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', split_part(coalesce(u.email, ''), '@', 1)),
  'consultor'
from auth.users u
on conflict (id) do nothing;

-- Función auxiliar en esquema privado (no expuesto en Data API) para verificar rol gestor
create or replace function private.is_gestor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'gestor'
  );
$$;

revoke all on function private.is_gestor() from public, anon;
grant execute on function private.is_gestor() to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Tabla de configuración global (tarifa kWh por defecto $0.25)
-- -----------------------------------------------------------------------------
create table if not exists public.settings (
  id integer primary key default 1 check (id = 1),
  kwh_rate numeric(10, 4) not null default 0.2500 check (kwh_rate > 0),
  currency_symbol text not null default '$',
  night_session_label text not null default 'Sesión nocturna (8:30 PM – 2:00 AM)',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create index if not exists idx_settings_updated_by
  on public.settings (updated_by);

drop trigger if exists trg_settings_updated_at on public.settings;
create trigger trg_settings_updated_at
before update on public.settings
for each row execute function public.set_updated_at();

insert into public.settings (id, kwh_rate, currency_symbol, night_session_label)
values (1, 0.2500, '$', 'Sesión nocturna (8:30 PM – 2:00 AM)')
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 4. Tabla de lecturas diarias del medidor
-- -----------------------------------------------------------------------------
create table if not exists public.readings (
  id uuid primary key default gen_random_uuid(),
  reading_date date not null,
  meter_reading numeric(12, 3) not null check (meter_reading >= 0),
  kwh_delta numeric(12, 3) not null default 0 check (kwh_delta >= 0),
  rate_applied numeric(10, 4) not null default 0.2500 check (rate_applied > 0),
  cost numeric(12, 4) not null default 0 check (cost >= 0),
  is_meter_reset boolean not null default false,
  photo_path text,
  notes text,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_readings_date_created
  on public.readings (reading_date desc, created_at desc);

create index if not exists idx_readings_created_by
  on public.readings (created_by);

drop trigger if exists trg_readings_updated_at on public.readings;
create trigger trg_readings_updated_at
before update on public.readings
for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) en tablas
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.readings enable row level security;

-- Políticas de profiles
drop policy if exists "profiles_select_own_or_gestor" on public.profiles;
create policy "profiles_select_own_or_gestor"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id or (select private.is_gestor()));

drop policy if exists "profiles_update_gestor_only" on public.profiles;
create policy "profiles_update_gestor_only"
  on public.profiles
  for update
  to authenticated
  using ((select private.is_gestor()))
  with check ((select private.is_gestor()));

-- Políticas de settings (lectura autenticados, escritura solo gestor)
drop policy if exists "settings_select_authenticated" on public.settings;
create policy "settings_select_authenticated"
  on public.settings
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "settings_insert_gestor_only" on public.settings;
create policy "settings_insert_gestor_only"
  on public.settings
  for insert
  to authenticated
  with check ((select private.is_gestor()));

drop policy if exists "settings_update_gestor_only" on public.settings;
create policy "settings_update_gestor_only"
  on public.settings
  for update
  to authenticated
  using ((select private.is_gestor()))
  with check ((select private.is_gestor()));

drop policy if exists "settings_delete_gestor_only" on public.settings;
create policy "settings_delete_gestor_only"
  on public.settings
  for delete
  to authenticated
  using ((select private.is_gestor()));

-- Políticas de readings (lectura autenticados, escritura solo gestor)
drop policy if exists "readings_select_authenticated" on public.readings;
create policy "readings_select_authenticated"
  on public.readings
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "readings_insert_gestor_only" on public.readings;
create policy "readings_insert_gestor_only"
  on public.readings
  for insert
  to authenticated
  with check ((select private.is_gestor()));

drop policy if exists "readings_update_gestor_only" on public.readings;
create policy "readings_update_gestor_only"
  on public.readings
  for update
  to authenticated
  using ((select private.is_gestor()))
  with check ((select private.is_gestor()));

drop policy if exists "readings_delete_gestor_only" on public.readings;
create policy "readings_delete_gestor_only"
  on public.readings
  for delete
  to authenticated
  using ((select private.is_gestor()));

-- -----------------------------------------------------------------------------
-- 6. Bucket de Storage (meter-photos) y políticas RLS
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'meter-photos',
  'meter-photos',
  false,
  2097152, -- 2 MB límite máximo de seguridad (las fotos llegan en WebP ~50-80 KB)
  array['image/webp', 'image/jpeg', 'image/png']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "meter_photos_select_authenticated" on storage.objects;
create policy "meter_photos_select_authenticated"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'meter-photos' and (select auth.uid()) is not null);

drop policy if exists "meter_photos_insert_gestor_only" on storage.objects;
create policy "meter_photos_insert_gestor_only"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'meter-photos' and (select private.is_gestor()));

drop policy if exists "meter_photos_update_gestor_only" on storage.objects;
create policy "meter_photos_update_gestor_only"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'meter-photos' and (select private.is_gestor()))
  with check (bucket_id = 'meter-photos' and (select private.is_gestor()));

drop policy if exists "meter_photos_delete_gestor_only" on storage.objects;
create policy "meter_photos_delete_gestor_only"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'meter-photos' and (select private.is_gestor()));

-- =============================================================================
-- Nota rápida para asignar rol de Gestor a un usuario registrado:
--   update public.profiles set role = 'gestor' where email = 'tu-correo@ejemplo.com';
-- =============================================================================
