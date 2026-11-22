# Tech Stack

## Frontend
- Vanilla JS + HTML (žiadny framework)
- CSS: vlastné tokeny, biele pozadie, Pantone farby (definované v `.claude/` dizajnových súboroch)

## Backend / DB
- Supabase (PostgreSQL + PostgREST + RLS)
- RLS: povolenia cez `is_admin()` funkciu (nie cez role `authenticated`)

## Scrapers (`scraper/`)
- Node.js ES modules (`"type": "module"` v package.json)
- Playwright + playwright-extra + puppeteer-extra-plugin-stealth (browser-based scraping)
- Cheerio (HTML parsing)
- @supabase/supabase-js ^2.45.0
- @anthropic-ai/sdk ^1.7.0, @google/generative-ai ^0.24.1 (AI review)
- dotenv ^16.4.5

## Env
- Scraper env: `scraper/.env` (podľa `scraper/.env.example`)
- Node verzia: nie pinovaná, ale ES modules vyžadujú Node ≥16

## Jazyky
- Slovenčina: komentáre, premenné, SQL komentáre, UI texty — všetko po slovensky
