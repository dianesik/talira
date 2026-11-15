-- =====================================================================
-- PODKATEGÓRIE PRAVIDLÁ (2026-11-06)
-- ---------------------------------------------------------------------
-- Tabuľka pre správu pravidiel priraďovania podkategórií podľa kľúčových
-- slov v názve produktu. Admin panel robí CRUD, scraper číta pri štarte.
-- =====================================================================

begin;

create table if not exists public.podkategorie_pravidla (
  id          uuid        primary key default gen_random_uuid(),
  podkategoria text       not null,
  keywords    text[]      not null default '{}',
  poradie     integer     not null default 0,
  created_at  timestamptz default now()
);

-- Scraper číta cez service role (alebo anon ak povolíme), admin má plný prístup
alter table public.podkategorie_pravidla enable row level security;

create policy "podkat_read_all" on public.podkategorie_pravidla
  for select using (true);

create policy "podkat_admin_write" on public.podkategorie_pravidla
  for all using (auth.role() = 'authenticated');

-- Index pre rýchle zoradenie
create index if not exists podkategorie_pravidla_poradie_idx
  on public.podkategorie_pravidla (poradie);

-- Seed: hodnoty z filters.js PODKATEGORIE_MAP
insert into public.podkategorie_pravidla (podkategoria, keywords, poradie) values
  ('Parfémy',              ARRAY['parfum','parfém','eau de toilette','eau de parfum','eau de cologne','edt ','edp ','cologne','toilette','parfumovaná voda'], 10),
  ('Pleťová kozmetika',    ARRAY['pleťový krém','pleťová maska','sérum','anti-aging','anti-wrinkle','hydratačný krém','nočný krém','denný krém','očný krém','toner','micelárna'], 20),
  ('Telová kozmetika',     ARRAY['telové mlieko','telový krém','telový olej','sprchový gél','sprchový krém','kúpeľová soľ','kúpeľová pena','tělové'], 30),
  ('Vlasová kozmetika',    ARRAY['šampón','kondicionér','vlasová maska','vlasový olej','vlasový sérum','na vlasy','pre vlasy'], 40),
  ('Dekoratívna kozmetika',ARRAY['rúž','rtěnka','make-up','foundation','tónovaný','maskara','lak na nechty','očné tiene','eyeliner','concealer','bronzer','rozjasňovač','blush'], 50),
  ('Dezodoranty',          ARRAY['dezodorant','deodorant','antiperspirant'], 60),
  ('Masáže a kúpele',      ARRAY['masážny olej','masážny krém','kúpeľový olej'], 70);

commit;
