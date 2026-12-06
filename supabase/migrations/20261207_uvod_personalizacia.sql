-- =====================================================================
-- ÚVOD PO REGISTRÁCII (2026-12-07)
-- ---------------------------------------------------------------------
-- Pri prvom otvorení indexu sa ukáže okno s výberom obľúbených kategórií
-- a značiek (uvod.js). uvod_hotovy = true -> okno sa už neukáže
-- (aj keď ho preskočila). Používateľ smie meniť len tento stĺpec navyše.
-- Kto už má niečo vybrané v Môj účet, okno neuvidí.
-- Spustiť v Supabase -> SQL Editor.
-- =====================================================================
begin;
alter table public.profiles add column if not exists uvod_hotovy boolean not null default false;
grant update (uvod_hotovy) on public.profiles to authenticated;

update public.profiles p set uvod_hotovy = true
where exists (select 1 from public.user_categories c where c.user_id = p.id)
   or exists (select 1 from public.user_brands b where b.user_id = p.id);
commit;

-- OVERENIE: počet profilov s okienkom už vybaveným / spolu
-- select count(*) filter (where uvod_hotovy), count(*) from public.profiles;
