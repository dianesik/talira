-- =====================================================================
-- PROFIL: používateľ smie meniť len osobné údaje (2026-12-02, bod A9)
-- ---------------------------------------------------------------------
-- RLS rieši RIADOK (len vlastný), nie STĹPCE. Bez tohto si prihlásený
-- vedel cez API nastaviť subscription = 'active' alebo prepísať záznam
-- o súhlase. Profil vytvára trigger on_auth_user_created, takže priamy
-- INSERT z webu netreba. Platí aj pre admina cez web; predplatné sa
-- mení v SQL editore alebo serverom (service_role).
-- =====================================================================
begin;
revoke insert, update on public.profiles from anon, authenticated;
grant update (meno, priezvisko, telefon, pohlavie, rok_narodenia, budget)
  on public.profiles to authenticated;
commit;

-- OVERENIE: má vrátiť presne 6 riadkov (stĺpce vyššie).
-- select column_name from information_schema.column_privileges
-- where table_schema = 'public' and table_name = 'profiles'
--   and grantee = 'authenticated' and privilege_type = 'UPDATE' order by 1;
