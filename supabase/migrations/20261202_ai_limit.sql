-- =====================================================================
-- AI NÁKUPNÝ ZOZNAM: denný limit hľadaní na používateľa (2026-12-02)
-- ---------------------------------------------------------------------
-- Tabuľka nemá žiadne RLS politiky – priamo ju nečíta ani nemení nikto
-- okrem funkcie nižšie. Limit je vo funkcii, klient ho nevie zmeniť.
-- =====================================================================
begin;

create table if not exists public.ai_limit (
  user_id uuid not null references auth.users(id) on delete cascade,
  den     date not null,
  pocet   integer not null default 0,
  primary key (user_id, den)
);
alter table public.ai_limit enable row level security;

-- Započíta jedno hľadanie. true = smie pokračovať, false = limit vyčerpaný.
create or replace function public.zapocitaj_ai_hladanie()
returns boolean language plpgsql security definer set search_path = public as $$
declare
  limit_denne constant integer := 20;
  v integer;
begin
  if auth.uid() is null then return false; end if;
  insert into public.ai_limit as l (user_id, den, pocet)
  values (auth.uid(), (now() at time zone 'Europe/Bratislava')::date, 1)
  on conflict (user_id, den) do update set pocet = l.pocet + 1 where l.pocet < limit_denne
  returning l.pocet into v;
  return v is not null;
end; $$;

revoke all on function public.zapocitaj_ai_hladanie() from public, anon;
grant execute on function public.zapocitaj_ai_hladanie() to authenticated;

commit;
