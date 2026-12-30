-- =====================================================================
-- E-MAIL, KEĎ ZLACNIE VEC Z WISHLISTU – vlastný prepínač (2026-12-30)
-- ---------------------------------------------------------------------
-- Doteraz bol wishlist súčasťou „Daj mi vedieť“. Odteraz má vlastný súhlas, na začiatku vypnutý.
-- Kto má „Daj mi vedieť“ zapnuté už dnes, súhlasil aj s wishlistom (stálo to pri prepínači),
-- preto mu ostane zapnutý s pôvodným dátumom súhlasu. Nikomu inému sa nič nezapne.
-- Starý stĺpec wishlist_notif má predvolené true, to nie je súhlas, preto sa nepoužíva.
-- Riadky chráni existujúce RLS tabuľky notification_prefs (každý vidí a mení len svoj).
-- Spustiť v Supabase -> SQL Editor po 20261229_upozornenia.sql. Dá sa spustiť aj opakovane.
-- =====================================================================
begin;

alter table public.notification_prefs enable row level security;

-- 1) Stĺpce; prenos súhlasu len pri prvom spustení, aby opakovanie nikomu nič nezaplo
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'notification_prefs' and column_name = 'wishlist_zlacnenie') then
    alter table public.notification_prefs
      add column wishlist_zlacnenie              boolean not null default false,
      add column wishlist_zlacnenie_suhlas_at    timestamptz,
      add column wishlist_zlacnenie_odhlasene_at timestamptz;
    update public.notification_prefs
      set wishlist_zlacnenie = true, wishlist_zlacnenie_suhlas_at = upozornenia_suhlas_at
      where upozornenia and upozornenia_suhlas_at is not null;
  end if;
end $$;

-- 2) Čas súhlasu určuje server, nie prehliadač. Zapnutie už nenuluje upozornenia_poslane_at,
--    aby po vypnutí a zapnutí neprišiel v ten istý deň druhý e-mail.
create or replace function public.zapis_suhlas_upozornenia() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.upozornenia_suhlas_at := case when new.upozornenia then now() end;
    new.upozornenia_odhlasene_at := null;
    new.wishlist_zlacnenie_suhlas_at := case when new.wishlist_zlacnenie then now() end;
    new.wishlist_zlacnenie_odhlasene_at := null;
    return new;
  end if;

  new.upozornenia_suhlas_at := old.upozornenia_suhlas_at;
  new.upozornenia_odhlasene_at := old.upozornenia_odhlasene_at;
  if new.upozornenia and not old.upozornenia then
    new.upozornenia_suhlas_at := now();
    new.upozornenia_odhlasene_at := null;
  elsif old.upozornenia and not new.upozornenia then
    new.upozornenia_odhlasene_at := now();
  end if;

  new.wishlist_zlacnenie_suhlas_at := old.wishlist_zlacnenie_suhlas_at;
  new.wishlist_zlacnenie_odhlasene_at := old.wishlist_zlacnenie_odhlasene_at;
  if new.wishlist_zlacnenie and not old.wishlist_zlacnenie then
    new.wishlist_zlacnenie_suhlas_at := now();
    new.wishlist_zlacnenie_odhlasene_at := null;
  elsif old.wishlist_zlacnenie and not new.wishlist_zlacnenie then
    new.wishlist_zlacnenie_odhlasene_at := now();
  end if;
  return new;
end $$;

-- 3) Odhlásenie jedným klikom z e-mailu vypne oboje (e-mail je spoločný)
create or replace function public.odhlasit_upozornenia(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.notification_prefs set upozornenia = false, wishlist_zlacnenie = false where odhlasit_token = p_token;
  return found;
end $$;
revoke all on function public.odhlasit_upozornenia(uuid) from public;
grant execute on function public.odhlasit_upozornenia(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

-- OVERENIE: wishlist má mať zapnutý rovnako veľa ľudí ako „Daj mi vedieť“
-- select count(*) filter (where upozornenia) as daj_mi_vediet, count(*) filter (where wishlist_zlacnenie) as wishlist from public.notification_prefs;
