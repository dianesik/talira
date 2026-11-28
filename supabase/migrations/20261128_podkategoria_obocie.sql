-- =====================================================================
-- Nová podkategória Líčenie › obočie (2026-11-28)
-- Pravidlo (kľúčové slová) pre automatické zaradenie; samotná podkategória je
-- definovaná v kategorie.js a scraper/src/taxonomia.js.
-- =====================================================================

insert into public.podkategorie_pravidla (kategoria, podkategoria, keywords, poradie)
select 'Líčenie', 'obočie',
       ARRAY['obočie','obočia','na obočie','ceruzka na obočie','gél na obočie'], 70
where not exists (
  select 1 from public.podkategorie_pravidla
  where lower(kategoria) = 'líčenie' and lower(podkategoria) = 'obočie'
);
