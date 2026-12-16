# PLÁN — Zabezpečenie projektu „Talira"

> **Historický dokument (september 2026).** Plán je zrealizovaný (beta checklist A0–A9). Hosting je Netlify, nie Cloudflare.

## 1. Ciele a ne-ciele

**Ciele (aktuálna fáza):**
1. Odstrániť hardcoded heslo z `admin.html` → Supabase Auth (email + heslo).
2. Ochrániť dáta pred zápisom/úpravou/mazaním kýmkoľvek cez anon key → RLS.
3. Verejné čítanie ponechať (stránka je content web).
4. Zabezpečiť transport a konfiguráciu (HTTPS, bezpečnostné hlavičky, správna práca s kľúčmi).
5. Dáta **nesmú sa stratiť** → záloha pred migráciou + reverzibilné kroky.

**Ne-ciele (mimo rozsahu teraz):**
- Normalizácia schémy (FK medzi `zlavy`/`eshopy`/`eshop_akcie`) — roadmapa, nie súčasť fázy security.
- Automatizácia/scraping cien (Edge Functions) — neskoršia fáza.
- Framework/refactor frontendu — len nevyhnutné úpravy.

## 2. Aktéri a požiadavky

| Aktér | Možnosti | Požiadavka |
|---|---|---|
| Návštevník (anon) | čítať zľavy, akcie, recenzie, logá, banner | nesmie písať; `nastavenia` čítať len banner |
| Admin (tím 2–3) | prihlásenie email+heslo | plný CRUD na `zlavy`, `eshop_akcie`, `eshopy`, `eshop_recenzie`, `nastavenia` |

**Funkčné požiadavky:**
- Prihlásenie emailom + heslom cez Supabase Auth, bez registrácie iných používateľov.
- Obnova relácie po obnovení stránky (session persist).
- Odhlásenie.
- Čisté chybové hlášky (nesprávne prihlásenie, RLS denied).

**Bezpečnostné požiadavky:**
- RLS zapnuté na všetkých tabuľkách s policies podľa rolí.
- Zápis len registrovaným adminom (`admin_users`).
- `service_role` key nikdy do frontendu.
- Záloha dát pred akýmkoľvek zásahom.
- Bezpečnostné hlavičky + HTTPS na hostingu.

## 3. Zvažované alternatívy

- **A) Plochý whitelist cez JWT claim** — rýchle, zle škálovateľné na tím → zavrhnuté.
- **B) Vrstva Edge Functions nad všetkými writes** — max. kontrola/audit, ale predražené → opcia neskôr.
- **C) ✅ RLS policies + `admin_users` + Supabase Auth (email/heslo)** — štandard, CRUD v `admin.html` funguje bez zmeny (supabase-js pripája JWT automaticky). → **vybrané.**

## 4. Cieľová architektúra

```
Browser (index/overene) ──┬─ anon key ──→ Supabase
                          │                ├─ zlavy, eshop_akcie, eshopy, eshop_recenzie → SELECT (RLS: USING true)
                          │                └─ get_public_settings() → len banner (SECURITY DEFINER)
Browser (admin) ──────────┴─ Auth email+heslo ─→ Supabase
                                ├─ signInWithPassword → JWT
                                └─ CRUD (zlavy, eshop_akcie, eshopy, eshop_recenzie, nastavenia)
                                     RLS: INSERT/UPDATE/DELETE len cez is_admin() (auth.uid() IN admin_users)
```

## 5. Dátový model (nové objekty)

```sql
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.admin_users where id = auth.uid()); $$;

create table public.admin_users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz default now()
);
alter table public.admin_users enable row level security;
```

### RLS prehľad

| Tabuľka | SELECT | INSERT/UPDATE/DELETE |
|---|---|---|
| `zlavy` | `USING (true)` | `is_admin()` |
| `eshop_akcie` | `USING (true)` | `is_admin()` |
| `eshopy` | `USING (true)` | `is_admin()` |
| `eshop_recenzie` | `USING (true)` | `is_admin()` |
| `nastavenia` | **žiadne priame** — len `get_public_settings()` | `is_admin()` |

`nastavenia` dostane `get_public_settings()` (SECURITY DEFINER) vracajúci iba `banner_text`, `banner_url`.
Vypnúť `REALTIME` na tabuľkách.

## 6. Plán implementácie (fázy)

| Fáza | Obsah | Kto |
|---|---|---|
| 0 | Pohotovostné opatrenie — `admin.html` nedávať verejne | Oba |
| 1 | Záloha dát (pg_dump/Snapshot + CSV) + baseline počtov | Užívateľ (dashboard) |
| 2 | SQL migrácia (RLS, admin_users, is_admin, get_public_settings) | Užívateľ (dashboard) |
| 3 | Supabase Auth (email+heslo, vytvoriť 2–3 admin užívateľov, insert do admin_users) | Užívateľ (dashboard) |
| 4 | Refactor `admin.html` (Auth login, session, logout, error handling) | Agent |
| 5 | Úprava `index.html` + `overene-eshopy.html` (banner cez RPC, error handling) | Agent |
| 6 | Transport/hosting hardening (HTTPS, CSP, `_headers`) | Agent + užívateľ |
| 7 | Verifikácia (testovacia matica) | Oba |

## 7. Testovacia matica verifikácie

| Operácia | Anon | Admin |
|---|---|---|
| SELECT `zlavy` | ✅ | ✅ |
| INSERT/UPDATE/DELETE `zlavy` | ❌ (RLS) | ✅ |
| SELECT `nastavenia` priamo | ❌ | ✅ |
| `get_public_settings()` | ✅ (len banner) | ✅ |
| Prihlásenie / obnova relácie / odhlásenie | — | ✅ |

## 8. Riziká a mitigácie

| Riziko | Mitigácia |
|---|---|
| Strata dát pri migrácii | Fáza 1 záloha + reverzibilné SQL + baseline |
| Chybná policy → koncový používateľ nevidí dáta | Testovacia matica pred produkciou |
| Zabudnutý `service_role` key vo frontende | Fáza 6 kontrola |
| Brute-force prihlásenie | Supabase Auth rate-limiting + potvrdenie emailu |