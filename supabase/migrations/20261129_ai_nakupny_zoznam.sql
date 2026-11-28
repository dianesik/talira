-- Bod 12: AI nákupný zoznam uložený k účtu používateľa.
-- Každý riadok = jedna položka zoznamu (hľadaná vec + voliteľne vybraná zľava), s odškrtnutím.
-- Spustiť v Supabase Studio → SQL editor.

create table if not exists public.ai_zoznam (
    id          bigint generated always as identity primary key,
    user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
    hladane     text not null,                 -- čo používateľ chcel (napr. "šampón na mastné vlasy")
    zlava_id    bigint references public.zlavy (id) on delete set null,
    nazov       text,                          -- odpis názvu produktu (aby ostal aj keď zľava zmizne)
    hotovo      boolean not null default false,
    created_at  timestamptz not null default now()
);

create index if not exists ai_zoznam_user_idx on public.ai_zoznam (user_id, created_at desc);

alter table public.ai_zoznam enable row level security;

-- Každý vidí a spravuje len svoje položky.
drop policy if exists ai_zoznam_select on public.ai_zoznam;
create policy ai_zoznam_select on public.ai_zoznam for select using (auth.uid() = user_id);

drop policy if exists ai_zoznam_insert on public.ai_zoznam;
create policy ai_zoznam_insert on public.ai_zoznam for insert with check (auth.uid() = user_id);

drop policy if exists ai_zoznam_update on public.ai_zoznam;
create policy ai_zoznam_update on public.ai_zoznam for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists ai_zoznam_delete on public.ai_zoznam;
create policy ai_zoznam_delete on public.ai_zoznam for delete using (auth.uid() = user_id);
