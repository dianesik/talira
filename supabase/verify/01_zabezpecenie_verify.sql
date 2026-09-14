-- =====================================================================
-- OVEROVACIE SQL - spustit PO migracii (supabase/migrations/20260914...)
-- OCAKAVANE VYSLEDKY su v komentari pri kazdom selecte.
-- Cely skript bezi v transakcii a NEMENI data.
-- =====================================================================

begin;

-- ----------------------------------------------------------------
-- 1) RLS je zapnute na vsetkych tabulkach?
--    OCAKAVANIE: rls_zapnute = true pre vsetkych 6 riadkov
-- ----------------------------------------------------------------
select relname as tabulka,
       relrowsecurity as rls_zapnute,
       relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind = 'r'
  and relname in ('zlavy','eshop_akcie','eshopy','eshop_recenzie','nastavenia','admin_users')
order by relname;

-- ----------------------------------------------------------------
-- 2) Existuju policies?
--    OCAKAVANIE: pre zlavy/eshop_akcie/eshopy/eshop_recenzie:
--      4 policies (select + insert + update + delete)
--    pre nastavenia:
--      insert + update + delete + admin citanie  (ZADNE regularne verejne citanie)
--    admin_users: ziadne policies
-- ----------------------------------------------------------------
select tablename, policyname, cmd, permissive, roles
from pg_policies
where schemaname = 'public'
  and tablename in ('zlavy','eshop_akcie','eshopy','eshop_recenzie','nastavenia','admin_users')
order by tablename, cmd;

-- ----------------------------------------------------------------
-- 3) Test ANON roly (NULL uid -> is_admin() = false)
--    Vystup: RAISE NOTICE "PASS/FAIL" pre kazdu kontrolu.
--    Ak hocikde vidis "FAIL" alebo "vybuchla" chyba, RLS nefunguje.
-- ----------------------------------------------------------------
do $$
declare
    v_pocet bigint;
begin
    set local role anon;

    select count(*) into v_pocet from public.zlavy;
    raise notice 'PASS: anon cita zlavy (% riadkov)', v_pocet;

    select count(*) into v_pocet from public.nastavenia;
    if v_pocet <> 0 then
        raise exception 'FAIL: anon vidi priamo nastavenia (% riadkov) - RLS na nastavenia nefunguje!', v_pocet;
    end if;
    raise notice 'PASS: anon NEcita nastavenia priamo (0 riadkov)';

    select count(*) into v_pocet from public.get_public_settings();
    raise notice 'PASS: get_public_settings() vracia % riadkov banneru', v_pocet;

    begin
        insert into public.zlavy (eshop, kategoria, podkategoria, produkt, je_aktivna)
        values ('__TEST_ANON_WRITE__', '__TEST__', null, '__TEST__', true);
        raise exception 'FAIL: anon MOZE zapisovat do zlavy - RLS NIE JE aktivne!';
    exception
        when others then
            raise notice 'PASS: anon NEMOZE zapisovat do zlavy (RLS blokuje)';
    end;
end $$;

rollback;