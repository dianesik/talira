-- Strážca plánovača: Netlify funkcia „strazca“ (každú hodinu) overí, či naplánované nočné úlohy
-- naozaj odštartovali. Keď je počítač vypnutý, pošle e-mail.
-- Funkcia vracia len časy a plán (bez správ z behov), tabuľky ostávajú len pre admina.
-- Spustiť v Supabase → SQL Editor. Dá sa spustiť aj opakovane.

create or replace function public.planovac_stav()
returns json
language sql
stable
security definer
set search_path = public
as $$
  select json_build_object(
    'ping', (select hodnota from public.nastavenia where kluc = 'planovac_ping'),
    'plan', coalesce((select json_agg(json_build_object(
              'uloha', uloha, 'nazov', nazov, 'zapnute', zapnute, 'dni', dni,
              'cas', to_char(cas, 'HH24:MI'), 'upravene', upravene))
            from public.nocny_plan), '[]'::json),
    'behy', coalesce((select json_agg(json_build_object('uloha', uloha, 'zaciatok', zaciatok))
            from public.nocny_behy where zaciatok > now() - interval '3 days'), '[]'::json)
  );
$$;

revoke all on function public.planovac_stav() from public;
grant execute on function public.planovac_stav() to anon, authenticated;
