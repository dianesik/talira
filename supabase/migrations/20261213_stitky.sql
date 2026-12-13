-- Jednotný výstup scraperov (docs/scrapery.md), 2026-12-13.
--   scraper_produkty.stitky   — prečo produkt ostal v „Nové" (chýba kategória, podozrivá cena…); admin ich ukazuje na kartách
--   zlavy.archiv_dovod        — prečo je zľava v archíve: rucne | recheck | nevidene | stare | cena
--                               Scraper vráti z archívu zľavu, ktorú znova vidí platnú, okrem tých, čo archivovala Diana ručne.
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane.

ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS stitky text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.zlavy ADD COLUMN IF NOT EXISTS archiv_dovod text;

CREATE INDEX IF NOT EXISTS scraper_produkty_stitky ON public.scraper_produkty USING gin (stitky);

-- doterajšie archívy, ktoré stiahol recheck (má o tom záznam v histórii)
UPDATE public.zlavy z SET archiv_dovod = 'recheck'
WHERE NOT z.je_aktivna AND z.archiv_dovod IS NULL
  AND EXISTS (SELECT 1 FROM public.zlavy_historia h WHERE h.zlavy_id = z.id AND NOT h.je_aktivna);
