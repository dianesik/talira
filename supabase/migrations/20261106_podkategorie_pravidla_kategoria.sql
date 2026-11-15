-- =====================================================================
-- PODKATEGÓRIE PRAVIDLÁ — kategoria stĺpec + seed podľa Alza taxonómie
-- (2026-11-06)
-- =====================================================================

begin;

alter table public.podkategorie_pravidla
  add column if not exists kategoria text;

-- Re-seed podľa Alza kategórií
delete from public.podkategorie_pravidla;

-- ─── TECHNIKA ────────────────────────────────────────────────────────────────
insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) values
  ('Technika', 'Mobily',                   ARRAY['smartphone','smartfón','iphone','galaxy s','galaxy a','redmi','xiaomi','realme','motorola'], 10),
  ('Technika', 'Notebooky',                ARRAY['notebook','laptop','macbook','chromebook','ultrabook'], 11),
  ('Technika', 'Tablety',                  ARRAY['tablet','ipad','galaxy tab','lenovo tab'], 12),
  ('Technika', 'Televízie',                ARRAY['televízia','smart tv','oled tv','qled','ampled','nanotv'], 13),
  ('Technika', 'Slúchadlá a reproduktory', ARRAY['slúchadlá','headphones','airpods','earbuds','reproduktor','bluetooth reproduktor','soundbar'], 14),
  ('Technika', 'Smart hodinky a fitness',  ARRAY['smart hodinky','smartwatch','fitness náramok','fitbit','garmin','polar hodinky'], 15),
  ('Technika', 'Fotoaparáty a kamery',     ARRAY['fotoaparát','kamera','gopro','objektív','dron','gimbal'], 16),
  ('Technika', 'Počítačové príslušenstvo', ARRAY['klávesnica','myš','monitor','webkamera','router','hub usb'], 17),
  ('Technika', 'Nabíjačky a powerbanky',   ARRAY['powerbank','nabíjačka','nabíjací kábel','power bank','bezdrôtová nabíjačka'], 18);

-- ─── DOM A ZÁHRADA ───────────────────────────────────────────────────────────
insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) values
  ('Domácnosť', 'Kuchynské spotrebiče',  ARRAY['kávovar','kávovár','robot kuchynský','mixér','hriankovač','kanvica','rýchlovarná','airfryer','fritéza','toster'], 20),
  ('Domácnosť', 'Domáce spotrebiče',     ARRAY['vysávač','robotický vysávač','žehlička','parný čistič','sušič','klimatizácia','ventilátor','odvlhčovač'], 21),
  ('Domácnosť', 'Záhradná technika',     ARRAY['sekačka','kosačka','fúkač','motorová píla','záhradná pumpa','záhradná hadica'], 22),
  ('Domácnosť', 'Smart home a svietidlá',ARRAY['smart home','smart žiarovka','led pásik','inteligentné svietidlo','smarthome','zigbee'], 23),
  ('Domácnosť', 'Pracie prostriedky',    ARRAY['prací prášok','aviváž','kapsuly na pranie','prací gél','odstraňovač škvŕn'], 24),
  ('Domácnosť', 'Čistiace prostriedky',  ARRAY['čistiaci prostriedok','dezinfekcia','wc gel','umývací prostriedok'], 25);

-- ─── ŠPORT ───────────────────────────────────────────────────────────────────
insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) values
  ('Šport', 'Fitness a posilňovanie', ARRAY['činky','kettlebell','podložka na cvičenie','odporová guma','bežecký pás','eliptický'], 30),
  ('Šport', 'Cyklistika',             ARRAY['bicykel','helma na bicykel','cyklistická helma','cyklodres','cyklistické'], 31),
  ('Šport', 'Outdoor a kempovanie',   ARRAY['stan','spací vak','turistická palica','turistický batoh','kemping'], 32),
  ('Šport', 'Vodné športy',           ARRAY['paddleboard','kajak','plávanie','plavecké'], 33),
  ('Šport', 'Zimné športy',           ARRAY['lyže','snowboard','lyžiarska helma','lyžiarske okuliare','lyžiarske rukavice'], 34);

-- ─── ZDRAVIE ─────────────────────────────────────────────────────────────────
insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) values
  ('Zdravie', 'Doplnky stravy',        ARRAY['proteín','whey','kreatín','vitamín','omega 3','magnézium','probiotiká','kolagén'], 40),
  ('Zdravie', 'Lieky a zdravotnícke',  ARRAY['náplasť','obväz','dezinfekčný prostriedok','teplomer','tlakomer'], 41),
  ('Zdravie', 'Masáže a relaxácia',    ARRAY['masážna pištoľ','masážna stolička','masážna podložka','masážny valec'], 42);

-- ─── PARFÉMY ─────────────────────────────────────────────────────────────────
insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) values
  ('Parfémy', 'Dámske parfémy',    ARRAY['pour femme','for her','for women','dámsky parfum'], 50),
  ('Parfémy', 'Pánske parfémy',    ARRAY['pour homme','for men','for him','pánsky parfum'], 51),
  ('Parfémy', 'Eau de Parfum',     ARRAY['eau de parfum','edp ','parfumovaná voda'], 52),
  ('Parfémy', 'Eau de Toilette',   ARRAY['eau de toilette','edt ','toaletná voda'], 53),
  ('Parfémy', 'Eau de Cologne',    ARRAY['eau de cologne','cologne'], 54),
  ('Parfémy', 'Telové vône',       ARRAY['body mist','telová hmla','parfumovaný telový krém'], 55);

-- ─── KOZMETIKA (Notino) ──────────────────────────────────────────────────────
insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie) values
  ('Kozmetika', 'Čistenie pleti',      ARRAY['micelárna','odličovač','čistiaci gél','čistiaca pena','odličovacie'], 60),
  ('Kozmetika', 'Tonikum a esencia',   ARRAY['tonikum','toner','esencia','pleťová voda'], 61),
  ('Kozmetika', 'Sérum',               ARRAY['sérum','pleťové sérum','anti-aging sérum','ampoule'], 62),
  ('Kozmetika', 'Pleťové krémy',       ARRAY['pleťový krém','denný krém','nočný krém','hydratačný krém','očný krém','anti-aging','anti-wrinkle'], 63),
  ('Kozmetika', 'Pleťové masky',       ARRAY['pleťová maska','sheet mask','peel-off maska'], 64),
  ('Kozmetika', 'Opaľovanie',          ARRAY['opaľovací','spf ','sun protection','after sun'], 65),
  ('Kozmetika', 'Telová kozmetika',    ARRAY['telové mlieko','telový krém','telový olej','sprchový gél','sprchový krém','kúpeľová soľ','kúpeľová pena','tělové'], 66),
  ('Kozmetika', 'Vlasová kozmetika',   ARRAY['šampón','kondicionér','vlasová maska','vlasový olej','vlasové sérum'], 67),
  ('Kozmetika', 'Dekoratívna kozmetika',ARRAY['rúž','rtěnka','make-up','foundation','maskara','lak na nechty','očné tiene','eyeliner','concealer','bronzer','blush'], 68),
  ('Kozmetika', 'Dezodoranty',         ARRAY['dezodorant','deodorant','antiperspirant'], 69);

commit;
