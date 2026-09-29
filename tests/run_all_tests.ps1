# Jediny spustovac test suite pre index/overene-eshopy.
#
# DOPLNENIE po predoslej chybe: harnessy sa musia volat s SPRAVNYM vstupom.
#   * index_*_harness.js  -> extrahovaný inline <script> z index.html (nie HTML!)
#   * hero_*/white_canvas -> overene-eshopy.html (nie index.html!)
#   * mobile_*            -> index.html
#   * svetly_dizajn       -> repo root (nájde všetky stranky s .hero gradientom)
#   * akcie_kod           -> repo root (nájde všetky stranky s renderKartaAkcie)
# Kazdy beh zobrazi ciel, aby bolo vidiet, co sa testuje.
#
# Vyuzitie (z korena repozitara):
#   powershell -File tests\run_all_tests.ps1
#   powershell -File tests\run_all_tests.ps1 -Repo "C:\in\C\kamy\repo"

param([string]$Repo = "")

$T = $PSScriptRoot
# Bez -Repo ukazuj na rodicovský priečinok tests/ (teda samotný repozitár),
# aby runner nebol viazaný na cestu jedného stroja.
if (-not $Repo) { $Repo = (Split-Path $T -Parent) }
$failed = 0
$rows = @()

function Invoke-Node($file, $arg, $label) {
  $o = & node $file $arg 2>&1 | Out-String
  $m = [regex]::Match($o, '=== VYSLEDOK: (\d+) OK / (\d+) FAIL ===')
  if ($m.Success) {
    $ok = [int]$m.Groups[1].Value; $f = [int]$m.Groups[2].Value
  } else {
    $ok = ([regex]::Matches($o, '(?m)^\s*OK\b')).Count
    $f  = ([regex]::Matches($o, '(?m)^\s*FAIL\b')).Count
  }
  $script:failed += $f
  $script:rows += [pscustomobject]@{ Test = $label; Target = (Split-Path $arg -Leaf); OK = $ok; FAIL = $f }
  if ($f -gt 0) {
    Write-Host "  ZLYHANIA v ${label}:" -ForegroundColor Red
    ($o -split "`n" | Where-Object { $_ -match '^\s*FAIL' } | Select-Object -First 8) | ForEach-Object { Write-Host "     $_" }
  }
}

Write-Host "`n=== PRIPRAVA: extrakcia inline skriptu z index.html ===" -ForegroundColor Cyan
# index.html je ciste UTF-8 (meta charset=UTF-8, bez BOM). PowerShell 5.1 Get-Content -Raw
# by bez BOM cital ako ANSI/Windows-1250 a zle kodoval slovenske znaky -> mojibake.
$html = [IO.File]::ReadAllText("$Repo\index.html", [Text.Encoding]::UTF8)
$m = [regex]::Matches($html, '(?s)<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>')
$main = $null
foreach ($s in $m) { if ($s.Groups[1].Value -match 'aplikujFiltre') { $main = $s.Groups[1].Value } }
if (-not $main) { Write-Host "  CHYBA: nenašiel sa inline skript s aplikujFiltre" -ForegroundColor Red; exit 2 }
$mainFile = "$T\index_main.js"
[IO.File]::WriteAllText($mainFile, $main, (New-Object Text.UTF8Encoding $false))
Write-Host "  index_main.js: $($main.Length) znakov (hlavny logicky skript z index.html)"

Write-Host "`n=== 1. index.html - logika (nadpisy, paginacia) ===" -ForegroundColor Cyan
Invoke-Node "$T\index_nadpisy_harness.js"  $mainFile 'index_nadpisy_harness'
Invoke-Node "$T\index_paginacia_harness.js" $mainFile 'index_paginacia_harness'
Invoke-Node "$T\index_paginacia_edge.js"    $mainFile 'index_paginacia_edge'

Write-Host "`n=== 2. Svetly dizajn + akcie (kód raz) ===" -ForegroundColor Cyan
# Oba testy si samy vyhľadajú stranky, ktoré ku kontraktu patria:
#   svetly_dizajn -> vsetky s .hero gradientom (index.html aj archiv.html)
#   akcie_kod     -> vsetky s renderKartaAkcie (index.html aj archiv.html)
Invoke-Node "$T\svetly_dizajn_test.js"   $Repo 'svetly_dizajn (vsetky svetle stranky)'
Invoke-Node "$T\akcie_kod_test.js"       $Repo 'akcie_kod (vsetky stranky s akciami)'

Write-Host "`n=== 3. overene-eshopy.html - kontrakt tmavého dizajnu ===" -ForegroundColor Cyan
Write-Host "  (tato stranka ZOSTAVA tma: .hero-sekcia, .btn-spat, .vyhoda-pill)" -ForegroundColor DarkGray
Invoke-Node "$T\hero_gradient_test.js" "$Repo\overene-eshopy.html" 'hero_gradient'
Invoke-Node "$T\hero_solid_test.js"    "$Repo\overene-eshopy.html" 'hero_solid'
Invoke-Node "$T\white_canvas_test.js"  "$Repo\overene-eshopy.html" 'white_canvas'

Write-Host "`n=== 4. index.html - mobilna responzivita ===" -ForegroundColor Cyan
Invoke-Node "$T\mobile_responsive_test.js" "$Repo\index.html" 'mobile_responsive (staticky)'
Invoke-Node "$T\mobile_console_test.js"    "$Repo\index.html" 'mobile_console (playwright)'

Write-Host "`n=== 5. scraper npm test ===" -ForegroundColor Cyan
Push-Location "$Repo\scraper"
$npmOut = & npm test 2>&1 | Out-String
Pop-Location
$npmPass = [int]([regex]::Match($npmOut, 'pass (\d+)').Groups[1].Value)
$npmFail = [int]([regex]::Match($npmOut, 'fail (\d+)').Groups[1].Value)
if ($npmFail -eq 0 -and $npmPass -gt 0) { $npmFail = 0 } else { $npmFail = [Math]::Max($npmFail, 1) }
$script:failed += $npmFail
$script:rows += [pscustomobject]@{ Test = 'scraper npm test'; Target = 'scraper'; OK = $npmPass; FAIL = $npmFail }

Write-Host "`n=== SUHRN ===" -ForegroundColor Cyan
$rows | Format-Table -AutoSize | Out-String | Write-Host
$totalOk = ($rows | Measure-Object OK -Sum).Sum
if ($failed -eq 0) {
  Write-Host "  VSETKO ZELENE: $totalOk asercii, 0 zlyhani`n" -ForegroundColor Green
  exit 0
} else {
  Write-Host "  ZLYHANI: $failed asercii`n" -ForegroundColor Red
  exit 1
}
