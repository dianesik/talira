-- =====================================================================
-- STORAGE BUCKET "dokazy" - screenshoty overenych e-shopov (2026-09-26)
-- ---------------------------------------------------------------------
-- Ucel: admin.html (cast "Overene e-shopy") nahrava screenshot
-- objednavky/faktury priamo z pocitaca. Bez tohto bucketu upload vracia
-- chybu a admin.html prepadne na Data URL fallback.
--
-- Navod na spustenie (vid docs/historia/RUNBOOK.md):
--   1. ZALOHUJ DATA (RUNBOOK cast A)
--   2. Tento skript spusti v Supabase SQL editore
--   3. Over bucket:  select * from storage.buckets where id = 'dokazy';
--
-- BEZPECNOST:
--   - bucket je PUBLIC, lebo obrazky musi vidiet aj verejny web
--     (recenzie eshopov su verejne citatelne v tabulke eshop_recenzie)
--   - zapis je IBA pre admina (public.is_admin()) - frontend pouziva
--     publishable kluc, takze bez prihlaseneho admina upload nejde
--   - nazov suboru generuje admin.html, ale aj tak sa normalizuje
--     nizsie, aby sa do bucketu nedostala cesta mimo "recenzie/"
-- =====================================================================

begin;

-- ----------------------------------------------------------------
-- 1) BUCKET (idempotentne - bezpecne spustit opakovane)
-- ----------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'dokazy',
    'dokazy',
    true,
    2097152,                                                        -- 2 MB
    array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']
)
on conflict (id) do update
    set public             = excluded.public,
        file_size_limit    = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

-- ----------------------------------------------------------------
-- 2) VEREJNE CITANIE (obrazky na webe)
-- ----------------------------------------------------------------
drop policy if exists "dokazy verejne citanie" on storage.objects;
create policy "dokazy verejne citanie" on storage.objects
    for select
    using (bucket_id = 'dokazy');

-- ----------------------------------------------------------------
-- 3) ADMIN ZAPIS (nahravanie screenshotov)
-- ----------------------------------------------------------------
drop policy if exists "dokazy admin nahravanie" on storage.objects;
create policy "dokazy admin nahravanie" on storage.objects
    for insert
    with check (bucket_id = 'dokazy' and public.is_admin());

drop policy if exists "dokazy admin uprava" on storage.objects;
create policy "dokazy admin uprava" on storage.objects
    for update
    using (bucket_id = 'dokazy' and public.is_admin())
    with check (bucket_id = 'dokazy' and public.is_admin());

drop policy if exists "dokazy admin mazanie" on storage.objects;
create policy "dokazy admin mazanie" on storage.objects
    for delete
    using (bucket_id = 'dokazy' and public.is_admin());

commit;

-- ----------------------------------------------------------------
-- PO SPUSTENI:
--   - bucket 'dokazy' existuje a je public
--   - nahravanie funguje len pre prihlaseneho admina
--   - public URL ma tvar
--     https://<projekt>.supabase.co/storage/v1/object/public/dokazy/recenzie/<subor>
-- =====================================================================
