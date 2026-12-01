-- Popis produktu z e-shopu (napr. Alza: "Bezdrôtové slúchadlá, Bluetooth 5.3, ...").
-- Začína typom produktu, preto ho AI pri zaraďovaní do kategórií a pri automatickej kontrole
-- vidí popri názve (názvy ako "REBECCA Diva BDVKOO44" alebo "Niceboy Stellar Pink" typ nehovoria).
-- Scraper ho ukladá, ak stĺpec existuje; bez migrácie všetko funguje ako doteraz.
-- Bezpečné: len pridáva nullable stĺpec, nič nemaže.

ALTER TABLE public.scraper_produkty
  ADD COLUMN IF NOT EXISTS popis TEXT;
