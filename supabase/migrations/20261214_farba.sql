-- Farba produktu (A3 Sport, Sport Vision: každá farba modelu je samostatný produkt s vlastným odkazom).
-- Web spája farby toho istého modelu do jednej karty a v detaile ukazuje ich názvy.
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane.
ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS farba text;
ALTER TABLE public.zlavy ADD COLUMN IF NOT EXISTS farba text;
