-- =====================================================================
-- UPOZORNENIA „DAJ MI VEDIEŤ“ (2026-12-29)
-- ---------------------------------------------------------------------
-- E-mail najviac raz denne o zľavách, ktoré človeka zaujímajú (scraper/src/upozornenia.js).
-- Posiela sa LEN po výslovnom zapnutí v Môj účet: upozornenia je na začiatku false aj pri
-- starších účtoch (starý stĺpec email má predvolené true, to nie je súhlas).
-- Spustiť v Supabase -> SQL Editor. Dá sa spustiť aj opakovane.
-- =====================================================================
begin;

-- 1) Odkedy je zľava na webe (nová alebo vrátená z archívu)
alter table public.zlavy add column if not exists aktivna_od timestamptz;

create or replace function public.nastav_aktivna_od() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.je_aktivna is distinct from false
     and (tg_op = 'INSERT' or old.je_aktivna is not distinct from false) then
    new.aktivna_od := now();
  end if;
  return new;
end $$;

drop trigger if exists trg_zlavy_aktivna_od on public.zlavy;
create trigger trg_zlavy_aktivna_od before insert or update of je_aktivna on public.zlavy
  for each row execute function public.nastav_aktivna_od();

-- 2) Súhlas a odhlásenie
alter table public.notification_prefs
  add column if not exists upozornenia             boolean not null default false,
  add column if not exists upozornenia_suhlas_at   timestamptz,
  add column if not exists upozornenia_odhlasene_at timestamptz,
  add column if not exists upozornenia_poslane_at  timestamptz,
  add column if not exists odhlasit_token          uuid not null default gen_random_uuid();
create unique index if not exists uq_notif_odhlasit_token on public.notification_prefs (odhlasit_token);

-- čas súhlasu určuje server, nie prehliadač
create or replace function public.zapis_suhlas_upozornenia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.upozornenia_suhlas_at := case when new.upozornenia then now() end;
  elsif new.upozornenia and not old.upozornenia then
    new.upozornenia_suhlas_at := now();
    new.upozornenia_odhlasene_at := null;
    new.upozornenia_poslane_at := null;
  elsif old.upozornenia and not new.upozornenia then
    new.upozornenia_suhlas_at := old.upozornenia_suhlas_at;
    new.upozornenia_odhlasene_at := now();
  else
    new.upozornenia_suhlas_at := old.upozornenia_suhlas_at;
    new.upozornenia_odhlasene_at := old.upozornenia_odhlasene_at;
  end if;
  return new;
end $$;

drop trigger if exists trg_notif_suhlas on public.notification_prefs;
create trigger trg_notif_suhlas before insert or update on public.notification_prefs
  for each row execute function public.zapis_suhlas_upozornenia();

-- 3) Čo už komu prišlo (aby sa zľava neopakovala); číta a zapisuje len scraper
create table if not exists public.upozornenia_poslane (
  user_id    uuid not null references auth.users (id) on delete cascade,
  zlava_id   bigint not null references public.zlavy (id) on delete cascade,
  cena       numeric(10,2),
  poslane_at timestamptz not null default now(),
  primary key (user_id, zlava_id)
);
alter table public.upozornenia_poslane enable row level security;
revoke all on public.upozornenia_poslane from anon, authenticated;

-- 4) Odhlásenie z e-mailu bez prihlásenia (netlify/functions/odhlasit.js)
create or replace function public.odhlasit_upozornenia(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_prefs set upozornenia = false where odhlasit_token = p_token;
  return found;
end $$;
revoke all on function public.odhlasit_upozornenia(uuid) from public;
grant execute on function public.odhlasit_upozornenia(uuid) to anon, authenticated;

commit;

-- OVERENIE: všade má byť 0 zapnutých
-- select count(*) filter (where upozornenia) as zapnute, count(*) as spolu from public.notification_prefs;
