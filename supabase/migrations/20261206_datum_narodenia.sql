-- =====================================================================
-- PROFIL: celý dátum narodenia namiesto roku (2026-12-06)
-- ---------------------------------------------------------------------
-- Ľudia pri „Rok narodenia“ písali celý dátum. Pribúda stĺpec
-- datum_narodenia; rok_narodenia ostáva a web ho dopĺňa z dátumu.
-- Spustiť v Supabase → SQL Editor PRED nasadením novej verzie ucet.html.
-- =====================================================================
begin;
alter table public.profiles
  add column if not exists datum_narodenia date
  check (datum_narodenia between date '1900-01-01' and date '2020-12-31');

-- Existujúci rok nevieme zmeniť na dátum (chýba deň a mesiac), ostáva v rok_narodenia.
grant update (datum_narodenia) on public.profiles to authenticated;
commit;

-- OVERENIE: má vrátiť 1 riadok.
-- select column_name from information_schema.columns
-- where table_schema = 'public' and table_name = 'profiles' and column_name = 'datum_narodenia';
