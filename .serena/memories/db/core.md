# DB Core — Supabase schéma

## Kľúčové tabuľky

### `scraper_produkty` — staging (čakajú na review)
- `id`, `eshop`, `produkt`, `kategoria`, `podkategoria`, `typ_parfumu`
- `nova_cena`, `povodna_cena`, `zlavnene_percento`
- `obrazok_url`, `odkaz_url` (UNIQUE — de-facto produkt identifikátor)
- `kupon_kod`, `eshop_akcia_id`
- `status`: `new` (Nové, `stitky` = dôvody) → `approved` (Čaká na publikovanie) → `published` | `rejected`
- `platna_do`

### `zlavy` — publikované zľavy (hlavná web tabuľka)
- `id`, `eshop`, `kategoria`, `podkategoria`, `typ_parfumu`
- `produkt`, `nova_cena`, `povodna_cena`, `zlavnene_percento`
- `obrazok_url`, `odkaz_url`, `platna_do`, `je_aktivna`
- `eshop_akcia_id` FK → `eshop_akcie`
- `cena_historia` JSONB (nevyužité; história je v tabuľke `ceny_historia`)
- `varianty`, `skupina_id`, `modelovy_rad`, `akcia_id`
- `produkt_id` UUID FK → `produkty_katalog` (nová kolumna z migrácie)

### `eshop_akcie` — akcie/kupóny e-shopov
- `id`, `eshop`, `nazov_akcie`, `zlava_text`, `odkaz_url`
- `platna_od`, `platna_do`, `je_aktivna`
- id=12: Vivantis BLACKFRIDAY (kupón BLACKFRIDAY, do 2026-11-30)
- id=13: Vivantis 10VIVA (kupón 10VIVA, bez dátumu)

### `parfum_znacky_filter` — brand allowlist
- `znacka`, `je_povolena` (bool), `je_nova` (bool), `kategoria` ('parfum' | 'kozmetika')
- UNIQUE: `(znacka, kategoria)`

### `podkategorie_pravidla` — auto-kategorizácia
- `kategoria`, `podkategoria`, `keywords`, `poradie`

### `produkty_katalog` — katalóg produktov (nová tabuľka)
- `id` UUID PK, `eshop`, `odkaz_url` UNIQUE
- `nazov`, `brand`, `kategoria`, `podkategoria`, `typ_parfumu`, `pohlavie`
- `obrazok_url`, `je_schvaleny` bool, `je_aktivny` bool
- `created_at`, `updated_at`

### `ceny_snapshots` — história cien
- `id` SERIAL, `produkt_id` UUID → `produkty_katalog`
- `eshop`, `datum`, `cena`, `povodna_cena`, `zlavnene_percento`
- `kupon_kod`, `cena_po_kupone`, `eshop_akcia_id`

## Invariants
- RLS: `is_admin()` funkcia (nie role `authenticated`) — pozri `mem:conventions`
- DDL len cez Supabase Studio
- `scraper_produkty.odkaz_url` je UNIQUE key

### Ďalšie (od 12/2026)
- `ceny_historia` — každá zmena ceny (zapisuje DB trigger): `eshop, odkaz_url, cena, cena_bez_kodu, povodna_cena, kupon_kod, zdroj, zaznamene_at`
- `zlavy.archiv_dovod` (`rucne|recheck|nevidene|stare|cena`), `zlavy.farba`, `zlavy.eshop_akcie_ids`
- `nocny_plan` (uloha, zapnute, dni 1–7, cas, spustit_teraz), `nocny_behy` (história), `nastavenia.planovac_ping`
- účty: `profiles`, `wishlist`, `shopping_list`, `user_brands`, `user_categories`, `spatna_vazba`, `ai_limit`
