# RUNBOOK — Nasadenie zabezpečenia

> **Historický dokument (september 2026).** Zabezpečenie je nasadené. Hosting je Netlify (`netlify.toml`), nie Cloudflare Pages.

Tento postup spúšťa **správca projektu (vy)** v Supabase dashboarde a na hostingu.
Kód a SQL sú už pripravené v repozitári. Postup je rozdelený na kroky A–H.
**Nepreskakuj zálohu (A).**

---

## A. ZÁLOHA DÁT (10 min)

**Supabase dashboard → Database → Backups**
- Zapnuté „Daily backups"? ak áno, skontroluj, že posledný beží.
- Manuálna poistka: **Database → SQL editor** spusti:

```sql
-- Počty riadkov ako baseline pre kontrolu po migrácii
select 'zlavy' as tabulka, count(*) from public.zlavy
union all select 'eshop_akcie', count(*) from public.eshop_akcie
union all select 'eshopy', count(*) from public.eshopy
union all select 'eshop_recenzie', count(*) from public.eshop_recenzie
union all select 'nastavenia', count(*) from public.nastavenia;
```

- Export každej tabuľky do CSV (Table Editor → 3 bodky → **Export to CSV**), ulož na disk.
- **Zaznamenaj si čísla** (ktorá tabuľka koľko riadkov) — po migrácii ich porovnáš.

## B. SQL MIGRÁCIA (5 min)

**Supabase dashboard → SQL editor → New query**

Otvoriť súbor: `supabase/migrations/20260914_zabezpecenie_rls.sql`

Skopíruj celý obsah a **Run**. Ak nie je žiadna červená chyba a na konci vidíš `Success`, migrácia prebehla (transakcia sa zapísala).

**Čo skript urobí:**
- Zapne RLS na všetkých 5 tabuľkách.
- Verejné čítanie ostane len na `zlavy`, `eshop_akcie`, `eshopy`, `eshop_recenzie`.
- Zápisy sú povolené len adminom z tabuľky `admin_users`.
- `nastavenia` sa stane priamo nečitateľnou pre anon; verejne sa číta len cez `get_public_settings()` (banner).
- Vypne realtime (nie je použitý).

## C. OVERENIE MIGRÁCIE (5 min)

**SQL editor → New query**, otvor `supabase/verify/01_zabezpecenie_verify.sql`, spusti.

Očakávané:
1. **RLS stav** → všetkých 6 tabuliek `true`.
2. **Policies** → zlavy/akcie/eshopy/recenzie: 4 policy (select, insert, update, delete); nastavenia: insert/update/delete + „admin citanie"; admin_users: žiadne.
3. **Anon test** → `pocet_zliav_anon_cita` = reálne číslo; `pocet_nastavenia_priamo_0` = `0`; `get_public_settings()` vráti riadky bannera; INSERT na `zlavy` skončí **chybou** („row-level security...") — **to je správne.**

Ak anon SELECT na `zlavy` vráti chybu namiesto počtu → migrácia má problém, STOP a kontaktuj ma.

## D. VYTVOR ADMINOV (10 min)

**Supabase dashboard → Authentication → Users → Add user**
1. Pre každého admina (2–3 ľudia) klikni **Add user**, vyplň email + silné heslo. (Email môže ostať nepotvrdený — užívatelia z dashboardu nepotrebujú potvrdenie.)
2. Vytvorených užívateľov zisti ich UUID:

```sql
select id, email from auth.users order by created_at;
```

3. **Pridaj ich do `admin_users`** (nahraď UUID):

```sql
insert into public.admin_users (id, email) values
('REPLACE-UUID-1', 'admin1@example.sk'),
('REPLACE-UUID-2', 'admin2@example.sk');
```

4. Over:

```sql
select * from public.admin_users;
```

**Nastavenia Auth (bezpečne):**
- **Authentication → Providers → Email** → zaškrtni Email, **odškrtni „Allow new users to sign up"** (verejná registrácia).
- (Odporúčame) **Authentication → Settings** → Session duration rozumne (napr. 24h / 30dni).

## E. DEPLOY NOVÉHO KÓDU (na hostingu)

Po migrácii (B) je **nevyhnutné** nasadiť nový kód — `index.html` teraz číta banner cez `get_public_settings()` a `admin.html` používa Supabase Auth prihlásenie.

- Nahraj nové verzie: `index.html`, `admin.html`, `overene-eshopy.html`, `_headers` (+ `logo.png`).
- Ak hostuješ na **Cloudflare Pages** → `_headers` sa aplikuje automaticky.
- Ak hostuješ inde → prenes bezpečnostné hlavičky podľa platformy (alebo aspoň CSP).

> ⚠️ **Kontrola kľúčov:** skontroluj, že v deploynutom kóde je LEN „sb_publishable_..." key. Nikdy tam nesmie byť `service_role`/`sb_secret_`.

## F. VERIFIKÁCIA V PREHĽADAČI (15 min)

**Verejná stránka (index.html) — normálne okno / inkognito:**
- [ ] Banner a zľavy sa načítavajú.
- [ ] DevTools → Console: žiadne červené chyby typu `permission denied`.

**Admin panel (admin.html):**
- [ ] Slabo prihlasovanie: zadaj **nesprávne** heslo → chybová hláška, žiadny prístup.
- [ ] Prihlás sa **správnym** emailom+heslom → admin obsah sa zobrazí.
- [ ] **Obnov stránku (F5)** → stále si prihlásený (session persist).
- [ ] Ulož zmenu (napr. edituj existujúci produkt) → funguje.
- [ ] Vytvor testovaciu zľavu, otestuj stav (Ukončiť/Aktivovať), zmazať.
- [ ] Sprav test: uprav + ulož akciu e-shopu a recenziu.
- [ ] Odhlás sa → vracia ťa na login.

**Bezpečnostný smoke test (kto neprihlásený):**

```js
// v konzole verejnej stránky (DevTools)
// 1) čítanie verejných dát = OK
await supabase.from('zlavy').select('*').limit(1)
// 2) zápis ako anon = CHYBA (RLS)
await supabase.from('zlavy').insert({ eshop: 'x', produkt: 'x' })
```

(2) musí vrátiť error — ak vráti dáta, RLS nie je aktívne, STOP.

## G. KONTROLA POČTOV (2 min)

Znovu spusti baseline dotaz z kroku A a porovnaj čísla — počty riadkov sa **nesmú zmeniť**.

## H. ROLLBACK (len ak treba)

Záloha (A) je primárna poistka — pri problémoch obnov z CSZ/Snapshotu.

Migráciu je možné vrátiť:

```sql
-- vrátenie migrácie (RLS OFF + drop funkcii a policies)
alter table public.zlavy disable row level security;
alter table public.eshop_akcie disable row level security;
alter table public.eshopy disable row level security;
alter table public.eshop_recenzie disable row level security;
alter table public.nastavenia disable row level security;
drop function if exists public.get_public_settings();
drop function if exists public.is_admin();
drop table if exists public.admin_users;
```

> Pozor: po rollbacku je web opäť **nezabezpečený** — do vyriešenia problémov stránku „admin.html" neprístupňuj verejne.

---

## Mapa súborov

```
supabase/migrations/20260914_zabezpecenie_rls.sql   ← B: spusti v SQL editore
supabase/verify/01_zabezpecenie_verify.sql           ← C: verifikácia
docs/historia/PLAN-zabezpecenie.md                            ← špecifikácia + plán
_headers                                             ← E: bezpečnostné hlavičky (Cloudflare Pages)
.backup-20260914/                                    ← lokálna záloha pôvodných súborov
```