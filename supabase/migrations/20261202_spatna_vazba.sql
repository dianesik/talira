-- =====================================================================
-- SPÄTNÁ VÄZBA OD TESTEROV (2026-12-02, bod G1)
-- ---------------------------------------------------------------------
-- Prihlásený smie správu len poslať (pod svojím účtom). Čítať, označiť
-- ako vybavenú a mazať smie len admin. Pri zrušení účtu sa správy zmažú.
-- =====================================================================
begin;

create table if not exists public.spatna_vazba (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sprava     text not null check (char_length(btrim(sprava)) between 3 and 2000),
  stranka    text check (char_length(stranka) <= 120),
  vybavene   boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.spatna_vazba enable row level security;

create policy "vazba vlozit vlastnu" on public.spatna_vazba
  for insert to authenticated with check (auth.uid() = user_id);
create policy "vazba admin cita" on public.spatna_vazba
  for select using (public.is_admin());
create policy "vazba admin meni" on public.spatna_vazba
  for update using (public.is_admin()) with check (public.is_admin());
create policy "vazba admin maze" on public.spatna_vazba
  for delete using (public.is_admin());

commit;
