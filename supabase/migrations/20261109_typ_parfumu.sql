-- Pridaj typ_parfumu (EDP / EDT / EDC / Telová vôňa) pre produkty z kategórie Parfémy
ALTER TABLE public.scraper_produkty ADD COLUMN IF NOT EXISTS typ_parfumu text;
ALTER TABLE public.zlavy           ADD COLUMN IF NOT EXISTS typ_parfumu text;
