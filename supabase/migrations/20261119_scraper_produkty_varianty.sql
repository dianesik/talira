-- Odtiene kozmetiky v čakárni na schválenie.
-- Scraper (Notino, Vivantis) ukladá rúže, make-upy, tiene… ako JEDEN produkt
-- s poľom varianty: [{ nazov, stara, nova, url, farba }]. Pri publikovaní
-- (admin, kozmetika-auto.js) sa pole prenesie do zlavy.varianty.
-- Bezpečné: len pridáva nullable stĺpec, nič nemaže.

ALTER TABLE public.scraper_produkty
  ADD COLUMN IF NOT EXISTS varianty JSONB;
