-- Plán nočných behov scraperov, ktorý sa nastavuje v admine (Nastavenia → Nočný beh).
-- Na počítači beží jediná úloha Windows (Talira-planovac, každých 15 minút), ktorá podľa
-- tejto tabuľky spúšťa scrapery a zapisuje výsledky do nocny_behy.
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane.

CREATE TABLE IF NOT EXISTS public.nocny_plan (
  uloha          text PRIMARY KEY,                       -- kľúč z scraper/src/nocny-beh.js (teta, notino, alza…)
  nazov          text NOT NULL,
  zapnute        boolean NOT NULL DEFAULT true,
  dni            smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}',   -- 1 = pondelok … 7 = nedeľa
  cas            time NOT NULL DEFAULT '09:00',          -- miestny čas počítača
  poradie        integer NOT NULL DEFAULT 0,
  spustit_teraz  boolean NOT NULL DEFAULT false,         -- admin: „Spustiť teraz“; plánovač ho vynuluje
  upravene       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.nocny_behy (
  id        bigserial PRIMARY KEY,
  uloha     text NOT NULL,
  sposob    text NOT NULL DEFAULT 'plan',                -- plan | rucne (Spustiť teraz) | prikaz (z príkazového riadku)
  zaciatok  timestamptz NOT NULL DEFAULT now(),
  koniec    timestamptz,
  stav      text NOT NULL DEFAULT 'caka' CHECK (stav IN ('caka', 'bezi', 'ok', 'upozornenie', 'problem')),
  sprava    text
);
CREATE INDEX IF NOT EXISTS nocny_behy_uloha_zaciatok_idx ON public.nocny_behy (uloha, zaciatok DESC);

ALTER TABLE public.nocny_plan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nocny_behy ENABLE ROW LEVEL SECURITY;

-- Len admin (plánovač na počítači používa service role, ten RLS obchádza).
DROP POLICY IF EXISTS "admin nocny_plan citanie" ON public.nocny_plan;
DROP POLICY IF EXISTS "admin nocny_plan zmena"   ON public.nocny_plan;
DROP POLICY IF EXISTS "admin nocny_behy citanie" ON public.nocny_behy;
CREATE POLICY "admin nocny_plan citanie" ON public.nocny_plan FOR SELECT USING (public.is_admin());
CREATE POLICY "admin nocny_plan zmena"   ON public.nocny_plan FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin nocny_behy citanie" ON public.nocny_behy FOR SELECT USING (public.is_admin());

-- Doterajší plán (naplanuj.ps1 -Automatika). Pilulka je nová, preto zatiaľ vypnutá.
INSERT INTO public.nocny_plan (uloha, nazov, zapnute, dni, cas, poradie) VALUES
  ('recheck',  'Recheck zliav', true,  '{1,2,3,4,5,6,7}', '09:00', 1),
  ('sport',    'A3 Sport',      true,  '{1,2,3,4,5,6,7}', '09:15', 2),
  ('teta',     'Teta Drogéria', true,  '{1}',             '12:00', 3),
  ('notino',   'Notino',        true,  '{1}',             '12:30', 4),
  ('vivantis', 'Vivantis',      true,  '{1}',             '13:00', 5),
  ('pilulka',  'Pilulka',       false, '{1}',             '13:30', 6),
  ('alza',     'Alza Dni',      true,  '{3}',             '11:00', 7)
ON CONFLICT (uloha) DO NOTHING;
