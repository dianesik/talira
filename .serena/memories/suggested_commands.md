# Suggested Commands

Všetky scraper príkazy sa spúšťajú z adresára `scraper/` (nie z root projektu).

```powershell
cd C:\Users\user\Desktop\talira\scraper
```

## Scrapers (npm scripts)

```powershell
npm run vivantis           # Vivantis ≥40% RRP zľava
npm run vivantis:dry       # dry-run (bez DB zmien)
npm run notino             # Notino ≥40% zľava
npm run tetadrogeria       # Teta Drogéria ≥40%
npm run sportvision        # Sport Vision ≥50%
npm run bf                 # Black Friday scraper (Vivantis BF)
npm run bf:dry
```

## Auto-review

```powershell
npm run review:auto        # auto-review nových produktov (všetky eshopy)
npm run review:auto-dry
```

## Fix scripty (priamo cez node)

```powershell
node src/parfumy-auto.js           # auto-review parfumov
node src/parfumy-auto.js --eshop all
node src/parfumy-auto.js --dry-run
node src/kozmetika-auto.js         # krok 1: vygeneruj kozmetika-queue.json
node src/kozmetika-auto.js --apply # krok 2: publikuj podľa queue
node src/cleanup.js                # čistenie neaktívnych
```

## Git / Windows špecifiká

```powershell
# Čítanie UTF-8 súborov v PowerShell — VŽDY s -Encoding utf8
Get-Content súbor.html -Encoding utf8

# Radšej Python na manipuláciu s UTF-8 súbormi
python -c "open('f.html', encoding='utf-8').read()"
```

## Testy

```powershell
npm test   # node --test (z scraper/)
```
