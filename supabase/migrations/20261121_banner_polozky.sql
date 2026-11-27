-- Rozšírenie get_public_settings() o banner_polozky
-- Umožňuje verejne čítať vlastné položky banneru (JSON pole) bez priameho prístupu k tabuľke nastavenia.

create or replace function public.get_public_settings()
returns table (kluc text, hodnota text)
language sql
stable
security definer
set search_path = public
as $$
    select kluc, hodnota
    from public.nastavenia
    where kluc in ('banner_text', 'banner_url', 'banner_polozky');
$$;
