-- Pridá stĺpec je_nova na sledovanie značiek čakajúcich na schválenie.
-- Scraper ho nastaví na true pre každú novú značku, ktorú nenašiel v DB.
-- Admin ho po schválení/zamietnutí nastaví späť na false.

ALTER TABLE public.parfum_znacky_filter
  ADD COLUMN IF NOT EXISTS je_nova BOOLEAN NOT NULL DEFAULT false;
