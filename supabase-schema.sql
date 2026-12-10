-- Run this whole script in Supabase Dashboard -> SQL Editor.
-- It creates the profile and complaint tables, basic role support and Row Level Security.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'resident' check (role in ('resident','admin','authority')),
  created_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  owner_email text,
  category text not null,
  observed_date date not null,
  observed_time time not null,
  duration text not null,
  location text not null,
  latitude double precision,
  longitude double precision,
  description text not null,
  status text not null default 'Submitted' check (status in ('Submitted','Under Review','In Progress','Resolved')),
  authority_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists complaints_user_id_idx on public.complaints(user_id);
create index if not exists complaints_created_at_idx on public.complaints(created_at desc);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name','Community member'), 'resident')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

alter table public.profiles enable row level security;
alter table public.complaints enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles
for select to authenticated using (id = auth.uid() or public.current_user_role() in ('admin','authority'));

drop policy if exists "Users can update own name" on public.profiles;
create policy "Users can update own name" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "Residents read own complaints; staff read all" on public.complaints;
create policy "Residents read own complaints; staff read all" on public.complaints
for select to authenticated using (user_id = auth.uid() or public.current_user_role() in ('admin','authority'));

drop policy if exists "Residents create own complaints" on public.complaints;
create policy "Residents create own complaints" on public.complaints
for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Staff update complaints" on public.complaints;
create policy "Staff update complaints" on public.complaints
for update to authenticated using (public.current_user_role() in ('admin','authority'))
with check (public.current_user_role() in ('admin','authority'));

-- After creating your account, promote the chosen account using its email:
-- update public.profiles
-- set role = 'admin'
-- where id = (select id from auth.users where email = 'YOUR_ADMIN_EMAIL');
--
-- For an authority account, use role = 'authority' instead.
-- Never expose the Supabase service_role key in frontend code.
