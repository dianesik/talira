# Konvencie

## Jazyk
- Všetko po slovensky: komentáre, premenné, SQL, UI texty
- Anglické výnimky: technické identifikátory (napr. `status`, `id`, `url`, `created_at`)

## DB naming
- tabuľky: `snake_case`, slovensky (napr. `scraper_produkty`, `parfum_znacky_filter`)
- stĺpce: `snake_case` (napr. `platna_do`, `je_aktivna`, `odkaz_url`)
- booleans: prefix `je_` (napr. `je_aktivna`, `je_schvaleny`, `je_nova`)

## Scraper scripty
- ES modules: `import`/`export`, žiadne `require()`
- `--dry-run` flag: povinný pre každý script meniaci DB
- `store.js` je shared helper — neduplicovať Supabase logiku

## RLS
- Autorizácia cez `is_admin()` SQL funkciu, NIE cez Postgres role `authenticated`
- Pozri migráciu: `supabase/migrations/20261115_fix_rls_authenticated_to_is_admin.sql`

## Brand filter
- `parfum_znacky_filter` má UNIQUE `(znacka, kategoria)` — tá istá značka môže byť v 'parfum' aj 'kozmetika'
- `store.js` lazy-loaduje `_brandFilter` a `_kanonKategorie` — cache platí počas behu procesu

## Frontend
- Žiadne generické gradienty ani generické farby — vlastná paleta
- Biele pozadie
- Dizajnové tokeny definované v `.claude/` (Pantone farby)
