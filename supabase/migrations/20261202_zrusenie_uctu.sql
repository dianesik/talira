-- =====================================================================
-- ZRUŠENIE VLASTNÉHO ÚČTU (2026-12-02, bod C4)
-- ---------------------------------------------------------------------
-- Prihlásený zmaže LEN svoj účet (auth.uid()). Naviazané tabuľky
-- (profil, wishlist, nákupný zoznam, preferencie, kódy, limity) sa
-- zmažú cez ON DELETE CASCADE. Admin účet sa takto zrušiť nedá.
-- Pozn.: zmaže sa aj záznam o prijatí podmienok – zásady ochrany údajov
-- dnes hovoria o jeho 3-ročnom uchovaní, treba zosúladiť (blok E).
-- =====================================================================
begin;

create or replace function public.zrusit_moj_ucet()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Neprihlásený' using errcode = '42501';
  end if;
  if public.is_admin() then
    raise exception 'Admin účet sa takto nedá zrušiť' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end; $$;

revoke all on function public.zrusit_moj_ucet() from public, anon;
grant execute on function public.zrusit_moj_ucet() to authenticated;

commit;
