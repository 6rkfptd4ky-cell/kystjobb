-- Kystjobb – databaseoppsett
-- Lim inn heile fila i Supabase → SQL Editor → New query, og trykk Run.
-- Kan køyrast på nytt utan å øydelegge noko.

-- ---------- Admin ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
grant execute on function public.is_admin() to anon, authenticated;

drop policy if exists "admin ser admin" on public.admins;
create policy "admin ser admin" on public.admins for select using (public.is_admin());

-- ---------- Bedrifter ----------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique default auth.uid() references auth.users on delete cascade,
  name text not null,
  website text,
  contact_email text,
  logo_path text,
  created_at timestamptz not null default now()
);
alter table public.companies enable row level security;

drop policy if exists "eigen bedrift les" on public.companies;
create policy "eigen bedrift les" on public.companies for select
  using (owner = auth.uid() or public.is_admin());
drop policy if exists "eigen bedrift ny" on public.companies;
create policy "eigen bedrift ny" on public.companies for insert to authenticated
  with check (owner = auth.uid());
drop policy if exists "eigen bedrift endre" on public.companies;
create policy "eigen bedrift endre" on public.companies for update to authenticated
  using (owner = auth.uid() or public.is_admin())
  with check (owner = auth.uid() or public.is_admin());

-- ---------- Stillingar ----------
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies on delete set null,
  company_name text not null,
  logo_path text,
  title text not null,
  place text not null,
  region text not null,
  type text not null,
  employment text,
  turnus text,
  deadline date,
  description text,
  apply_url text,
  apply_email text,
  source text not null default 'bedrift',   -- 'bedrift' | 'nav' | 'admin'
  source_url text,
  featured boolean not null default false,
  featured_requested boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by uuid default auth.uid() references auth.users on delete set null,
  created_at timestamptz not null default now()
);
alter table public.jobs add column if not exists featured_requested boolean not null default false;
create index if not exists jobs_status_idx on public.jobs (status, featured desc, created_at desc);
alter table public.jobs enable row level security;

drop policy if exists "stillingar les" on public.jobs;
create policy "stillingar les" on public.jobs for select
  using (status = 'approved' or created_by = auth.uid() or public.is_admin());

drop policy if exists "stillingar ny" on public.jobs;
create policy "stillingar ny" on public.jobs for insert to authenticated
  with check (
    public.is_admin()
    or (
      created_by = auth.uid()
      and status = 'pending'
      and featured = false
      and (company_id is null or exists (
        select 1 from public.companies c where c.id = company_id and c.owner = auth.uid()))
    )
  );

drop policy if exists "stillingar endre" on public.jobs;
create policy "stillingar endre" on public.jobs for update to authenticated
  using (public.is_admin() or created_by = auth.uid())
  with check (public.is_admin() or (created_by = auth.uid() and status = 'pending' and featured = false));

drop policy if exists "stillingar slett" on public.jobs;
create policy "stillingar slett" on public.jobs for delete to authenticated
  using (public.is_admin() or created_by = auth.uid());

-- ---------- Jobbvarsel ----------
create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  region text,
  type text,
  regions text[] not null default '{}',
  types text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.alerts add column if not exists regions text[] not null default '{}';
alter table public.alerts add column if not exists types text[] not null default '{}';
create unique index if not exists alerts_email_uniq on public.alerts (lower(email));
alter table public.alerts enable row level security;

drop policy if exists "alle kan melde seg på" on public.alerts;
create policy "alle kan melde seg på" on public.alerts for insert to anon, authenticated
  with check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');
drop policy if exists "admin ser varsel" on public.alerts;
create policy "admin ser varsel" on public.alerts for select using (public.is_admin());
drop policy if exists "admin slettar varsel" on public.alerts;
create policy "admin slettar varsel" on public.alerts for delete using (public.is_admin());

-- ---------- Logoar ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;

drop policy if exists "logo last opp" on storage.objects;
create policy "logo last opp" on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "logo endre" on storage.objects;
create policy "logo endre" on storage.objects for update to authenticated
  using (bucket_id = 'logos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "logo slett" on storage.objects;
create policy "logo slett" on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- Logo og namn følgjer bedrifta ----------
-- Når ei bedrift endrar logo eller namn, blir alle stillingane deira oppdaterte.
create or replace function public.sync_company_to_jobs() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.jobs set logo_path = new.logo_path, company_name = new.name
  where company_id = new.id;
  return new;
end $$;
drop trigger if exists company_sync on public.companies;
create trigger company_sync after update of logo_path, name on public.companies
  for each row execute function public.sync_company_to_jobs();

-- ---------- Vern mot falske annonsar ----------
alter table public.companies add column if not exists org_number text;
-- Ein konto kan ha maks 5 stillingar som ventar på godkjenning om gongen.
create or replace function public.pending_count() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.jobs where created_by = auth.uid() and status = 'pending';
$$;
grant execute on function public.pending_count() to authenticated;
drop policy if exists "stillingar ny" on public.jobs;
create policy "stillingar ny" on public.jobs for insert to authenticated
  with check (
    public.is_admin()
    or (
      created_by = auth.uid()
      and status = 'pending'
      and featured = false
      and public.pending_count() < 5
      and (company_id is null or exists (
        select 1 from public.companies c where c.id = company_id and c.owner = auth.uid()))
    )
  );

-- ---------- Jobbsøkarar: profil, favorittar og e-postvarsel ----------
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  email text,
  email_opt_in boolean not null default false,
  regions text[] not null default '{}',
  types text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "eigen profil les" on public.profiles;
create policy "eigen profil les" on public.profiles for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "eigen profil ny" on public.profiles;
create policy "eigen profil ny" on public.profiles for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "eigen profil endre" on public.profiles;
create policy "eigen profil endre" on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.favorites (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  job_id uuid not null references public.jobs on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
alter table public.favorites enable row level security;
drop policy if exists "eigne favorittar" on public.favorites;
create policy "eigne favorittar" on public.favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Automatisk henting frå NAV ----------
alter table public.jobs add column if not exists nav_uuid text;
create unique index if not exists jobs_nav_uuid_uniq on public.jobs (nav_uuid) where nav_uuid is not null;
update public.jobs set nav_uuid = substring(source_url from '([0-9a-f-]{36})$')
  where source = 'nav' and nav_uuid is null and source_url ~ '[0-9a-f-]{36}$';
create table if not exists public.nav_state (
  id int primary key,
  next_url text,
  updated_at timestamptz not null default now()
);
alter table public.nav_state enable row level security;
alter table public.jobs add column if not exists nav_modified text;
create table if not exists public.nav_seen (
  uuid text primary key,
  modified text
);
alter table public.nav_seen enable row level security;

-- ---------- Statistikk: visningar og favorittar ----------
alter table public.jobs add column if not exists views int not null default 0;
create or replace function public.count_view(p_job uuid) returns void
language sql security definer set search_path = public as $$
  update public.jobs set views = views + 1 where id = p_job and status = 'approved';
$$;
grant execute on function public.count_view(uuid) to anon, authenticated;

-- Bedrifta ser tala for sine eigne stillingar, admin ser alle.
create or replace function public.job_stats() returns table (job_id uuid, views int, favorites int)
language sql stable security definer set search_path = public as $$
  select j.id, j.views, (select count(*)::int from public.favorites f where f.job_id = j.id)
  from public.jobs j
  where j.created_by = auth.uid() or public.is_admin();
$$;
grant execute on function public.job_stats() to authenticated;

-- ---------- Automatisk jobbvarsel (Edge Function «jobbvarsel») ----------
alter table public.jobs add column if not exists notified_at timestamptz;
alter table public.alerts add column if not exists unsub_token uuid not null default gen_random_uuid();
create unique index if not exists alerts_unsub_idx on public.alerts (unsub_token);

-- Kystjobb: framheving med 3 vanlege plassar (kø) + 1 toppplass, 14 dagar kvar
alter table public.jobs add column if not exists featured_tier text check (featured_tier in ('standard','top'));
alter table public.jobs add column if not exists featured_until timestamptz;
alter table public.jobs add column if not exists featured_request_tier text check (featured_request_tier in ('standard','top'));
alter table public.jobs add column if not exists featured_queued_at timestamptz;

-- Tek bort utgått framheving og flyttar stillingar frå køen inn på ledige plassar
create or replace function public.refresh_featured() returns void
language plpgsql security definer set search_path = public as $$
declare free_slots int;
begin
  update jobs set featured = false, featured_tier = null, featured_until = null
   where featured and (featured_until < now() or status <> 'approved' or (deadline is not null and deadline < current_date));
  select 3 - count(*) into free_slots from jobs where featured and featured_tier is distinct from 'top';
  if free_slots > 0 then
    update jobs set featured = true, featured_tier = 'standard', featured_until = now() + interval '14 days',
                    featured_requested = false, featured_request_tier = null, featured_queued_at = null
     where id in (select id from jobs
                   where featured_queued_at is not null and not featured and status = 'approved'
                     and (deadline is null or deadline >= current_date)
                   order by featured_queued_at limit free_slots);
  end if;
end $$;
grant execute on function public.refresh_featured() to anon, authenticated;

-- Berre admin: p_tier = 'standard' (kø), 'top' (med ein gong) eller 'none' (fjern)
create or replace function public.feature_job(p_job uuid, p_tier text) returns text
language plpgsql security definer set search_path = public as $$
declare top_until timestamptz; pos int;
begin
  if not public.is_admin() then raise exception 'Berre admin kan framheve'; end if;
  perform public.refresh_featured();
  if p_tier = 'top' then
    select featured_until into top_until from jobs where featured and featured_tier = 'top' and id <> p_job limit 1;
    if found then
      return 'Toppplassen er oppteken til ' || coalesce(to_char(top_until at time zone 'Europe/Oslo', 'DD.MM.YYYY'), 'vidare');
    end if;
    update jobs set featured = true, featured_tier = 'top', featured_until = now() + interval '14 days',
                    featured_requested = false, featured_request_tier = null, featured_queued_at = null
     where id = p_job;
    return 'Toppplass i 14 dagar';
  elsif p_tier = 'standard' then
    update jobs set featured_queued_at = coalesce(featured_queued_at, now()) where id = p_job and not featured;
    perform public.refresh_featured();
    if (select featured from jobs where id = p_job) then return 'Framheva i 14 dagar'; end if;
    select count(*) into pos from jobs
     where featured_queued_at is not null and not featured
       and featured_queued_at <= (select featured_queued_at from jobs where id = p_job);
    return 'Alle 3 plassane er opptekne. Stillinga står som nr. ' || pos || ' i køen';
  else
    update jobs set featured = false, featured_tier = null, featured_until = null, featured_queued_at = null,
                    featured_requested = false, featured_request_tier = null
     where id = p_job;
    perform public.refresh_featured();
    return 'Framheving fjerna';
  end if;
end $$;
revoke execute on function public.feature_job(uuid, text) from anon;
grant execute on function public.feature_job(uuid, text) to authenticated;

-- Sjekk kvar time om framheving har gått ut, og flytt neste frå køen inn
select cron.schedule('framheving', '7 * * * *', 'select public.refresh_featured()');

-- Kystjobb: éin toppplass per fylke
create or replace function public.feature_job(p_job uuid, p_tier text) returns text
language plpgsql security definer set search_path = public as $$
declare top_until timestamptz; pos int; reg text;
begin
  if not public.is_admin() then raise exception 'Berre admin kan framheve'; end if;
  perform public.refresh_featured();
  if p_tier = 'top' then
    select region into reg from jobs where id = p_job;
    select featured_until into top_until from jobs
     where featured and featured_tier = 'top' and region = reg and id <> p_job limit 1;
    if found then
      return 'Toppplassen i ' || reg || ' er oppteken til ' || coalesce(to_char(top_until at time zone 'Europe/Oslo', 'DD.MM.YYYY'), 'vidare');
    end if;
    update jobs set featured = true, featured_tier = 'top', featured_until = now() + interval '14 days',
                    featured_requested = false, featured_request_tier = null, featured_queued_at = null
     where id = p_job;
    return 'Toppplass i ' || reg || ' i 14 dagar';
  elsif p_tier = 'standard' then
    update jobs set featured_queued_at = coalesce(featured_queued_at, now()) where id = p_job and not featured;
    perform public.refresh_featured();
    if (select featured from jobs where id = p_job) then return 'Framheva i 14 dagar'; end if;
    select count(*) into pos from jobs
     where featured_queued_at is not null and not featured
       and featured_queued_at <= (select featured_queued_at from jobs where id = p_job);
    return 'Alle 3 plassane er opptekne. Stillinga står som nr. ' || pos || ' i køen';
  else
    update jobs set featured = false, featured_tier = null, featured_until = null, featured_queued_at = null,
                    featured_requested = false, featured_request_tier = null
     where id = p_job;
    perform public.refresh_featured();
    return 'Framheving fjerna';
  end if;
end $$;
revoke execute on function public.feature_job(uuid, text) from anon;
grant execute on function public.feature_job(uuid, text) to authenticated;

-- Kystjobb: offentleg bedriftsside, redigere stillingar, bestille framheving
alter table public.companies add column if not exists about text;
alter table public.jobs add column if not exists edited_at timestamptz;

-- Offentleg utdrag av bedrifter (utan e-post, org.nr og eigar)
create or replace view public.company_public as
  select id, name, website, logo_path, about from public.companies;
grant select on public.company_public to anon, authenticated;

-- Bedrifta endrar eiga stilling (òg forlenge fristen)
create or replace function public.edit_job(p_job uuid, p jsonb) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from jobs where id = p_job and created_by = auth.uid()) then
    raise exception 'Du kan berre endre dine eigne stillingar';
  end if;
  if coalesce(trim(p->>'title'), '') = '' or coalesce(trim(p->>'description'), '') = '' or coalesce(trim(p->>'place'), '') = '' then
    raise exception 'Tittel, stad og skildring må vere fylt ut';
  end if;
  if (p->>'region') not in ('Finnmark','Troms','Nordland','Trøndelag','Møre og Romsdal','Vestland','Rogaland','Agder') then
    raise exception 'Ugyldig fylke';
  end if;
  if nullif(p->>'deadline', '') is not null and (p->>'deadline')::date > current_date + 120 then
    raise exception 'Søknadsfristen kan vere maks 120 dagar fram i tid';
  end if;
  if nullif(trim(p->>'apply_url'), '') is null and nullif(trim(p->>'apply_email'), '') is null then
    raise exception 'Legg inn anten søknadslenke eller e-post for søknad';
  end if;
  update jobs set
    title = left(trim(p->>'title'), 160), type = p->>'type', place = left(trim(p->>'place'), 80), region = p->>'region',
    employment = nullif(p->>'employment', ''), turnus = nullif(trim(p->>'turnus'), ''),
    deadline = nullif(p->>'deadline', '')::date, description = left(trim(p->>'description'), 6000),
    apply_url = nullif(trim(p->>'apply_url'), ''), apply_email = nullif(trim(p->>'apply_email'), ''),
    edited_at = now()
  where id = p_job;
  return 'Endringane er lagra';
end $$;
revoke execute on function public.edit_job(uuid, jsonb) from anon;
grant execute on function public.edit_job(uuid, jsonb) to authenticated;

-- Bedrifta bestiller framheving eller toppplass på ei publisert stilling
create or replace function public.request_feature(p_job uuid, p_tier text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if p_tier not in ('standard', 'top') then raise exception 'Ugyldig val'; end if;
  if not exists (select 1 from jobs where id = p_job and created_by = auth.uid() and status = 'approved') then
    raise exception 'Stillinga må vere publisert og di eiga';
  end if;
  if exists (select 1 from jobs where id = p_job and featured) then
    return 'Stillinga er alt framheva';
  end if;
  update jobs set featured_requested = true, featured_request_tier = p_tier where id = p_job;
  return 'Bestillinga er motteken';
end $$;
revoke execute on function public.request_feature(uuid, text) from anon;
grant execute on function public.request_feature(uuid, text) to authenticated;
-- Kontaktskjema: meldingar frå kystjobb.no. Berre Edge Function (service role) kan lese og skrive.
create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  topic text not null default 'Anna',
  message text not null,
  ip text
);
alter table public.contact_messages enable row level security;
create index if not exists contact_messages_ip_time on public.contact_messages (ip, created_at);
