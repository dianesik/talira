-- =====================================================================
-- PRÁVA FUNKCIÍ A LIMIT SPRÁV (2026-12-30, audit)
-- ---------------------------------------------------------------------
-- Spustiť v Supabase → SQL Editor (celý súbor naraz). Dá sa spustiť aj
-- opakovane. Dáta nemení, scrapery ani admin nič nespomalí.
--
-- 1) Vnútornú funkciu histórie cien volajú len triggre databázy, zvonku
--    ju nikto volať nemá. Triggre ju spúšťajú pod vlastníkom, preto
--    zápis histórie funguje ďalej.
-- 2) „Napíš nám“: najviac 20 správ od jedného účtu za 24 hodín a stav
--    „vybavené“ aj čas určuje databáza, nie prehliadač.
--
-- Na konci je kontrola: SPRÁVNY VÝSLEDOK JE 0 RIADKOV.
-- =====================================================================
begin;

revoke all on function public.zapis_cenu_riadok(text, text, numeric, numeric, numeric, text, text)
  from public, anon, authenticated;

create or replace function public.spatna_vazba_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;   -- skript so servisným kľúčom
  new.vybavene := false;
  new.created_at := now();
  if (select count(*) from public.spatna_vazba v
      where v.user_id = auth.uid() and v.created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Dnes si už poslala veľa správ. Skús to zajtra.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.spatna_vazba_limit() from public, anon, authenticated;

drop trigger if exists spatna_vazba_limit on public.spatna_vazba;
create trigger spatna_vazba_limit before insert on public.spatna_vazba
  for each row execute function public.spatna_vazba_limit();

create index if not exists spatna_vazba_user_cas_idx on public.spatna_vazba (user_id, created_at);

commit;

-- KONTROLA (len číta). Vypíše všetko, čo je otvorené a nemá byť. Čaká sa 0 riadkov.
select 'funkcia spustiteľná zvonku' as problem, p.oid::regprocedure::text as co
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
  and p.proname not in ('is_admin', 'get_public_settings', 'planovac_stav', 'odhlasit_upozornenia',
                        'admin_prehlad_uctov', 'admin_top_wishlist', 'zapocitaj_ai_hladanie', 'zrusit_moj_ucet')
union all
select 'tabuľka bez ochrany riadkov (RLS)', c.oid::regclass::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
union all
select 'zápis povolený každému: ' || cmd, schemaname || '.' || tablename || ' → ' || policyname
from pg_policies
where schemaname in ('public', 'storage') and permissive = 'PERMISSIVE' and cmd <> 'SELECT'
  and roles && array['public', 'anon', 'authenticated']::name[]
  and coalesce(nullif(qual, 'true'), '') !~ 'is_admin|uid\(\)|service_role'
  and coalesce(nullif(with_check, 'true'), '') !~ 'is_admin|uid\(\)|service_role';
