# Talira — Context Prompt pre nové vlákno

## Čo je Talira

Slovenský agregátor zliav/akcií na parfémy a kozmetiku. Scraper sťahuje produkty z e-shopov, ukladá ich do Supabase, admin v "Skeneri" ich schvaľuje a publikuje na web.

---

## Tech stack

- **Backend / DB**: Supabase (PostgreSQL + PostgREST)
- **Scrapers**: Node.js ES modules, `scraper/` adresár
- **Admin panel**: "Skener" — interná aplikácia na review produktov
- **Deployment branch**: `talira-rebrand`

---

## Databázové tabuľky (kľúčové)

### `scraper_produkty` — staging tabuľka
Produkty zo scraperových behov, čakajú na review.
- `id`, `eshop`, `produkt`, `kategoria`, `podkategoria`, `typ_parfumu`
- `nova_cena`, `povodna_cena`, `zlavnene_percento`
- `obrazok_url`, `odkaz_url` (= stabilný identifikátor produktu v rámci eshopu, UNIQUE key)
- `alza_url` (legacy alias pre odkaz_url)
- `kupon_kod`, `eshop_akcia_id`
- `status`: `'new'` → `'approved'` → `'published'` | `'rejected'`
- `platna_do` (dátum vypršania zľavy)

### `zlavy` — publikované zľavy (hlavná tabuľka pre web)
- `id`, `eshop`, `kategoria`, `podkategoria`, `typ_parfumu`
- `produkt`, `nova_cena`, `povodna_cena`, `zlavnene_percento`
- `obrazok_url`, `odkaz_url`
- `platna_do`, `je_aktivna`
- `eshop_akcia_id` (FK → `eshop_akcie`)
- `cena_historia` (JSONB — existuje, ale zatiaľ nevyužité pre históriu cien)
- `varianty`, `skupina_id`, `modelovy_rad`, `akcia_id`

### `eshop_akcie` — akcie/kupóny e-shopov
- `id`, `eshop`, `nazov_akcie`, `zlava_text`, `odkaz_url`
- `platna_od`, `platna_do`, `je_aktivna`
- **Vivantis BLACKFRIDAY**: id=12, kupón BLACKFRIDAY, platná do 2026-11-30
- **Vivantis 10VIVA**: id=13, kupón 10VIVA, platná bez dátumu

### `parfum_znacky_filter` — allowlist brandov
- `znacka`, `je_povolena` (bool), `je_nova` (bool), `kategoria` ('parfum' | 'kozmetika')
- UNIQUE constraint: `(znacka, kategoria)` — tá istá značka môže byť v parfum aj kozmetika

### `podkategorie_pravidla` — pravidlá pre auto-kategorizáciu
- `kategoria`, `podkategoria`, `keywords`, `poradie`

---

## Scraper súbory (v `scraper/src/`)

| Súbor | Čo robí |
|---|---|
| `store.js` | Shared Supabase helper — `upsertProdukty`, `autoRegistrujZnacky`, `nacitajBrandFilterPre`. Default `platna_do` = +30 dní, rešpektuje caller-supplied `platna_do`. |
| `vivantis-bf-scraper.js` | Scraper Vivantis Black Friday produktov. Posiela `platna_do: '2026-11-30'` do store. |
| `parfumy-auto.js` | Auto-review parfumov zo `scraper_produkty` (status='new'). Brand check → typ_parfumu → pohlavie → publikovanie do `zlavy`. Neznáme pohlavie = nechá na manuál. |
| `kozmetika-auto.js` | Dvojkrokový review kozmetiky: krok 1 → vygeneruje `kozmetika-queue.json`, krok 2 (`--apply`) → publikuje podľa queue. |
| `filters.js` | `priradPodkategoriu`, `priradZPravidiel` — kategorizačné funkcie. |
| `fix-vivantis-platna-do.js` | Jednorazový fix (už spustený): platna_do=2026-11-30 pre všetky Vivantis, vytvorenie 10VIVA akcie, prepojenie produktov. |

---

## Čo bolo spravené v session 2026-11-22 (nástroje + frontend)

1. **Serena MCP nainštalovaná** (`uv` v0.13.9 + `serena-agent` v2.1.0), zaregistrovaná globálne v Claude Code
   - `.serena/project.yml` commitnutý: projekt „Talira", LSP: `typescript` / `html` / `json`, `initial_prompt` s opisom stacku a súborov
   - `.serena/.gitignore` pridaný (ignoruje `/cache`, `project.local.yml`)
   - Serena sa automaticky aktivuje pri každej session z adresára Taliry
2. **Frontend cleanup** — PR #2 (Serena) a PR #3 (cleanup) mergnuté do `master`:
   - `index-novy.html` → `index.html` (nový dizajn hlavnej stránky: „Ahoj. Pozrime sa, čo zlacnelo.")
   - `admin2.html` → `admin.html` (admin panel premenovaný, `admin.html` je teraz hlavný admin)
   - Starý `admin.html` (148 KB) a starý `index.html` **vymazané** z gitu
   - Debug „Prototyp" link z nového indexu **odstránený**
3. **`vchod.html`**: drobná zmena textu (`40 %+` → `- 40%`)
4. **UTF-8 incident**: PowerShell `Get-Content` bez `-Encoding utf8` zkazil diakritiku v `index.html`
   - Obnovené z git blob `ba7eb52a` (pôvodný obsah `index-novy.html`, 70 384 B)
   - **Ponaučenie**: vždy `Get-Content -Encoding utf8`, alebo radšej Python na prácu s UTF-8 súbormi
5. **Master HEAD po mergi**: `98a9496`

---

## Čo bolo spravené v session 2026-11-18 (scrapers + DB)

1. **Zmazané** 257 Vivantis BLACKFRIDAY produktov so zlými obrázkami zo `scraper_produkty`
2. **Vytvorená** `eshop_akcie` id=12 pre Vivantis BLACKFRIDAY (kupón, platná do 2026-11-30)
3. **Opravená** kategória "Parfum" → "Parfémy" pre 4 produkty (fix-kategoria.js)
4. **parfumy-auto.js**: 2 parfumy autopublikované, 2 čakajú na manuálne pohlavie (Carolina Herrera Very Good Girl Elixir, DKNY Golden Delicious)
5. **kozmetika-auto.js**: 40 kozmetík publikovaných, 33 skip (zariadenia, sady, atď.)
6. **platna_do** = 2026-11-30 nastavená pre 72 aktívnych Vivantis produktov v `zlavy`
7. **Vytvorená** `eshop_akcie` id=13 pre Vivantis 10VIVA kupón, prepojených 40 produktov
8. **store.js opravený**: default platna_do zmenená z +7 dní na +30 dní, rešpektuje caller-supplied hodnoty
9. **vivantis-bf-scraper.js opravený**: posiela `platna_do: '2026-11-30'` pre BF produkty
10. **parfumy-auto.js opravený**: nacitajPovoleneBrandy() pridaný filter `.eq('kategoria', 'parfum')`
11. **kozmetika-auto.js opravený**: KOZMETIKA_KATEGORIE Set doplnená o 'pleť', 'telo', 'vlasy' (store-normalizované formy)

---

## Otvorené problémy

1. **Stale ceny**: Vivantis po BF začiatku zmenil ceny, publikované produkty majú staré hodnoty → treba re-scrape
2. **Manuálny review v Skeneri**:
   - 2 parfumy: nastav pohlavie (Dámske/Pánske/Unisex)
   - 33 kozmetík: nastav kategóriu alebo zamietni (zariadenia, darčekové sady, atď.)
3. **Blank obrázky**: niektoré Vivantis kozmetika produkty majú prázdny obrazok_url (Artdeco a iné)

---

## Nedokončená úloha: Systematizácia architektúry scraperového systému

Používateľka požiadala o návrh novej architektúry PRED vytváraním ďalších scraperov. Kľúčové požiadavky:

### Čo chceme dosiahnuť
- **Stable product IDs** ("zaIDčkovanie") — každý produkt má UUID, bez ohľadu na eshop
- **Price history** — sledovanie histórie cien v čase (kolumna `cena_historia` JSONB v `zlavy` existuje, ale nevyužitá)
- **Continuous brand-based scraping** — scraper ide cez celé kategórie pre povolené značky
- **Auto-activate/deactivate** — ak zľava ≥40%, produkt je aktívny; ak padne pod prah, automaticky sa deaktivuje
- **Produkty s aj bez kupónu** — ak kombinovaná zľava ≥40% (s alebo bez kupónu), uložiť oba varianty

### Navrhnutá architektúra (pracovný návrh z predošlého vlákna)

#### Nová tabuľka `produkty_katalog`
```sql
id UUID PRIMARY KEY DEFAULT gen_random_uuid()
eshop TEXT NOT NULL
odkaz_url TEXT UNIQUE NOT NULL   -- stabilný identifikátor (odkaz_url je UNIQUE key v scraper_produkty)
nazov TEXT
brand TEXT
kategoria TEXT
podkategoria TEXT
typ_parfumu TEXT
pohlavie TEXT
obrazok_url TEXT
je_schvaleny BOOLEAN DEFAULT false   -- prešiel review raz
je_aktivny BOOLEAN DEFAULT false     -- aktuálne spĺňa zľavový prah
created_at TIMESTAMPTZ DEFAULT now()
updated_at TIMESTAMPTZ DEFAULT now()
```

#### Nová tabuľka `ceny_snapshots` (plná história cien)
```sql
id SERIAL PRIMARY KEY
produkt_id UUID REFERENCES produkty_katalog(id)
eshop TEXT
datum DATE NOT NULL
cena NUMERIC
povodna_cena NUMERIC
zlavnene_percento NUMERIC
kupon_kod TEXT
cena_po_kupone NUMERIC
eshop_akcia_id INT REFERENCES eshop_akcie(id)
created_at TIMESTAMPTZ DEFAULT now()
```

#### Modifikácia `zlavy`
- Pridať `produkt_id UUID REFERENCES produkty_katalog(id)`

#### Nový scraper flow
1. Scrape produkt → UPSERT `produkty_katalog` ON CONFLICT (odkaz_url) → získaj `produkt_id`
2. INSERT do `ceny_snapshots` (dnešný snapshot)
3. Ak NOT `je_schvaleny` → flag pre review (scraper_produkty / admin)
4. Ak `je_schvaleny` AND zľava ≥40% → UPSERT `zlavy`, `je_aktivny=true`
5. Ak `je_schvaleny` AND zľava <40% → `zlavy.je_aktivna=false`, `je_aktivny=false`

#### Migračná cesta
1. Vytvor `produkty_katalog` tabuľku (DDL v Supabase Studio — REST API nepodporuje DDL)
2. Naplň z existujúcich `zlavy.odkaz_url`
3. Nastav `je_schvaleny=true` pre všetky aktuálne publikované produkty
4. Pridaj `produkt_id` FK do `zlavy` a napĺň
5. `scraper_produkty` zostane len pre NOVÉ produkty (prvý review)

### Stav návrhu
Architektúra bola **navrhnutá ale ešte vizualizovaná a nediskutovaná**. Vlákno sa skončilo pred tým, než bol diagram/vizualizácia vytvorená. Ďalší krok: prezentovať architektúru používateľke, získať spätnú väzbu, potom implementovať migráciu.

---

## Dôležité poznámky

- DDL (CREATE TABLE, ALTER TABLE) **musí bežať v Supabase Studio** — PostgREST nepodporuje DDL
- `odkaz_url` je dnes de-facto stabilný identifikátor produktu (UNIQUE v scraper_produkty)
- Scraper scripty sa musia nachádzať v `scraper/src/` (nie v temp adresároch) — Node.js hľadá packages relatívne k skriptu
- Brand filter: `parfum_znacky_filter` má UNIQUE `(znacka, kategoria)` — dôležité pri brand auto-registrácii
- `store.js` lazy-loaduje `_brandFilter` a `_kanonKategorie` — cache platí počas behu procesu
- Vivantis obrazok URLs: niektoré sa načítavajú len s refererom vivantis.sk → blank obrázky v admin

---

## Príkazy pre bežné operácie

```bash
# Z adresára scraper/
cd C:\Users\user\Desktop\talira\scraper

# Auto-review parfumov (Vivantis)
node src/parfumy-auto.js

# Auto-review parfumov (všetky eshopy)
node src/parfumy-auto.js --eshop all

# Auto-review kozmetiky — krok 1 (generuj queue)
node src/kozmetika-auto.js

# Auto-review kozmetiky — krok 2 (publikuj po editácii queue)
node src/kozmetika-auto.js --apply

# Dry-run (bez zmien v DB)
node src/parfumy-auto.js --dry-run
```
