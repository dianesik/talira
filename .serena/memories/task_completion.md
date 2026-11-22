# Task Completion

## Po scraper zmenách
1. `npm test` (z `scraper/`) — node --test
2. Dry-run pred spustením: `node src/<script>.js --dry-run`
3. Skontrolovať výstup — počet nových/publikovaných/skippnutých produktov

## Po frontend zmenách
- Žiadny build step — vanilla HTML/JS, priamo servované
- Skontrolovať kódovanie pri editácii HTML: vždy UTF-8
- Pozor: PowerShell `Get-Content` bez `-Encoding utf8` kazí diakritiku

## Po DB migráciách
- DDL len cez Supabase Studio (nie PostgREST)
- Migrácie uložiť do `supabase/migrations/YYYYMMDD_popis.sql`
- RLS politiky testovať pre anon aj authenticated rolu

## Linting / formatting
- Nie je nakonfigurovaný formátovač; dodržiavať existujúci štýl súboru
