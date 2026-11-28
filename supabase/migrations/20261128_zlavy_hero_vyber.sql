-- Bod 10: výber zliav do sekcie „Výber dňa" na indexe (hero) + poradie.
--  hero_vyber   = zľava sa zobrazí vo Výbere dňa (admin diamant)
--  hero_poradie = poradie v rámci Výberu dňa (menšie číslo = skôr)
-- Spustiť v Supabase Studio → SQL editor.

alter table public.zlavy
    add column if not exists hero_vyber boolean not null default false,
    add column if not exists hero_poradie integer not null default 0;

create index if not exists zlavy_hero_vyber_idx on public.zlavy (hero_vyber, hero_poradie) where hero_vyber;

comment on column public.zlavy.hero_vyber is 'Zobraziť túto zľavu v sekcii Výber dňa na indexe (admin).';
comment on column public.zlavy.hero_poradie is 'Poradie vo Výbere dňa (menšie = skôr).';
