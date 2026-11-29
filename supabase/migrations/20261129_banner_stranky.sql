-- Bežiaci pás zvlášť pre index a vchod (admin → Nastavenia → Bežiaci pás)
-- Mení LEN verejnú funkciu get_public_settings(): pridá kľúče banner_index a banner_vchod.
-- Tabuľka nastavenia sa nemení (admin do nej ukladá ako doteraz cez upsert podľa kluc).
-- Spustiť raz v Supabase → SQL editor.

create or replace function public.get_public_settings()
returns table (kluc text, hodnota text)
language sql
stable
security definer
set search_path = public
as $$
    select kluc, hodnota
    from public.nastavenia
    where kluc in ('banner_text', 'banner_url', 'banner_polozky', 'banner_index', 'banner_vchod');
$$;

grant execute on function public.get_public_settings() to anon, authenticated;
