-- =====================================================================
-- FIX: scraper_produkty.eshop_akcia_id - zly typ stlpca (2026-10-05)
-- ---------------------------------------------------------------------
-- PROBLEM
--   Migracia 20260918_scraper_vylepsenia.sql zalozila stlpec ako uuid:
--       alter table public.scraper_produkty
--         add column if not exists eshop_akcia_id uuid;
--   ale eshop_akcie.id je integer (serial) a zlavy.eshop_akcia_id je
--   takisto integer. Overene na live DB:
--       GET /rest/v1/eshop_akcie?select=id        -> { "id": 5 }   (cislo)
--       GET /rest/v1/zlavy?select=eshop_akcia_id   -> { "eshop_akcia_id": 5 }
--   Select v admine (<select id="spakcia-...">) preto posiela hodnotu
--   "5" a publish konci chybou:
--       22P02 invalid input syntax for type uuid: "5"
--   Chyba sa hlasi ako "Označenie publikované zlyhalo", pretoze INSERT
--   do zlavy (integer stlpec) prejde a zlyha az UPDATE scraper_produkty.
--   Vysledok: zlavy riadok sa vlozi, ale scraper_produkty zostane
--   status='new' -> pri opakovacom publikovani vznikaju duplikaty.
--
-- OPRAVA
--   Zmena typu na integer. Frontend (admin.html) je spravne - netreba
--   v nom nic menit, uz posiela spravnu hodnotu.
--
-- BEZPECNOST
--   Vsetky existujuce hodnoty eshop_akcia_id su null (zapis UUID sa
--   nikdy nepodaril), takze zmena typu nemenia ziadne data.
--   Pre istotu sa stlpec najprv vyprazdni.
--
-- PO APLIKACII
--   Nasledujuca migracia moze pridat FK na eshop_akcie(id) - je
--   odporucana, ale zámerne nie je v tomto sucasnom kroku.
-- =====================================================================

begin;

-- 1) Vyprazdnit stlpec (idempotne, bezpecne pre uuid aj integer).
update public.scraper_produkty set eshop_akcia_id = null;

-- 2) Zmena typu uuid -> integer, aby sedel s eshop_akcie.id a zlavy.eshop_akcia_id.
alter table public.scraper_produkty
    alter column eshop_akcia_id type integer
    using eshop_akcia_id::integer;

-- Overenie po ALTER (vypise "integer"):
--   select column_name, data_type
--   from information_schema.columns
--   where table_schema = 'public'
--     and table_name = 'scraper_produkty'
--     and column_name = 'eshop_akcia_id';

-- Volitelny nasledovny krok (az po overeni):
--   alter table public.scraper_produkty
--       add constraint scraper_produkty_eshop_akcia_id_fkey
--       foreign key (eshop_akcia_id)
--       references public.eshop_akcie(id) on delete set null;

commit;
