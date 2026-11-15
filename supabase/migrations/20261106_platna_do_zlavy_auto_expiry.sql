-- =====================================================================
-- AUTO-EXPIRY: platna_do na zlavy + scraper_produkty refresh (2026-11-06)
-- ---------------------------------------------------------------------
-- Pridava platna_do do zlavy ak este neexistuje (scraper_produkty ho
-- uz ma z migracie 20260918). Scraper bude pri kazdom upsert nastavovat
-- platna_do = now() + 7 dni; produkty ktore scraper znova nenajde
-- automaticky vyprsaju a zmiznú z index.html.
-- =====================================================================

begin;

-- platna_do na zlavy (index.html uz s nim pocita cez jePonukaAktivna)
alter table public.zlavy add column if not exists platna_do date;

-- Index pre rychle filtrovanie aktivnych produktov
create index if not exists zlavy_platna_do_idx on public.zlavy (platna_do)
    where platna_do is not null;

commit;
