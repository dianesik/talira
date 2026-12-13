# Naplánuje nočné scrapery v Plánovači úloh pre TENTO počítač a TOHO používateľa.
# Spustenie (PowerShell, nemusí byť ako správca):
#
#   .\scheduler\naplanuj.ps1                         # dnes o polnoci (najbližšia 00:00): Teta, Notino, Vivantis
#   .\scheduler\naplanuj.ps1 -Tyzdenne               # to isté, ale opakovane každý týždeň v ten istý deň
#   .\scheduler\naplanuj.ps1 -Datum 2026-12-07 -Cas 23:00 -Eshopy teta,notino
#   .\scheduler\naplanuj.ps1 -Denne -Eshopy recheck -Cas 07:00   # kontrola platnosti zliav každý deň
#   .\scheduler\naplanuj.ps1 -Automatika -Nahlad     # ukáže, čo by sa naplánovalo; nič nemení
#   .\scheduler\naplanuj.ps1 -Automatika             # ZRUŠÍ staré Talira úlohy a nastaví celý týždenný plán
#   .\scheduler\naplanuj.ps1 -Planovac               # ODPORÚČANÉ: zruší staré Talira úlohy a nastaví jedinú úlohu
#                                                    # Talira-planovac (každých 15 min); plán sa potom mení v admine
#                                                    # (Nastavenia → Nočný beh)
#   .\scheduler\naplanuj.ps1 -Zrus                   # zruší všetky Talira úlohy
#   .\scheduler\naplanuj.ps1 -Zoznam                 # vypíše naplánované úlohy
#
# Úlohy sa spúšťajú jedna po druhej: každá začne o 'Odstup' minút po predošlej a nočný
# spúšťač (nocny-beh.js) ich navyše sám radí do fronty (zámok), takže nikdy nebežia naraz.
# Počítač musí byť zapnutý a Ty prihlásená (môže byť zamknutý) — Notino beží v okne prehliadača.

param(
  [string]$Datum,                                   # RRRR-MM-DD; predvolene: najbližšia polnoc
  [string]$Cas = '00:00',                           # čas prvej úlohy
  [string[]]$Eshopy = @('teta', 'notino', 'vivantis'),
  [int]$Odstup = 30,                                # minút medzi štartmi
  [switch]$Tyzdenne,
  [switch]$Denne,                                   # opakovane každý deň (napr. recheck)
  [switch]$Zrus,
  [switch]$Zoznam,
  [switch]$Automatika,                              # celý plán naraz (tabuľka $plan nižšie)
  [switch]$Nahlad,                                  # s -Automatika: len vypíše plán
  [switch]$Planovac                                 # jediná úloha, plán v admine (src/planovac.js)
)

$ErrorActionPreference = 'Stop'
$predpona = 'Talira-'
$vzor = 'Talira*'                                   # zoznam a zrušenie aj starších úloh ("Talira - Teta")

if ($Zoznam) {
  Get-ScheduledTask | Where-Object { $_.TaskName -like $vzor } |
    ForEach-Object { $i = $_ | Get-ScheduledTaskInfo; [pscustomobject]@{ Uloha = $_.TaskName; Stav = $_.State; Dalsi_start = $i.NextRunTime; Posledny_vysledok = $i.LastTaskResult } } |
    Format-Table -AutoSize
  return
}

if ($Zrus) {
  Get-ScheduledTask | Where-Object { $_.TaskName -like $vzor } | ForEach-Object {
    Unregister-ScheduledTask -TaskName $_.TaskName -Confirm:$false
    Write-Host "Zrušená: $($_.TaskName)"
  }
  return
}

$scraperDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node -ErrorAction Stop).Source
$pouzivatel = "$env:USERDOMAIN\$env:USERNAME"
# Čakanie na zámok (až 12 h) aj samotný beh (Alza až 12 h) sa musia zmestiť do limitu úlohy.
$nastavenia = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 24)
$principal = New-ScheduledTaskPrincipal -UserId $pouzivatel -LogonType Interactive -RunLevel Limited

function Register-TaliraUloha($e, $trigger) {
  $akcia = New-ScheduledTaskAction -Execute $node -Argument "src\nocny-beh.js $e" -WorkingDirectory $scraperDir
  Register-ScheduledTask -TaskName "$predpona$e" -Action $akcia -Trigger $trigger -Settings $nastavenia -Principal $principal `
    -Description "Talira - automatická úloha $e" -Force | Out-Null
}

if ($Planovac) {
  Get-ScheduledTask | Where-Object { $_.TaskName -like $vzor } | ForEach-Object {
    Unregister-ScheduledTask -TaskName $_.TaskName -Confirm:$false
    Write-Host "Zrušená stará: $($_.TaskName)"
  }
  # Každých 15 minút pozrie plán v databáze. Bez -WakeToRun (nebudí počítač každú štvrťhodinu):
  # zmeškané behy sa dobehnú po zapnutí, najviac 12 hodín po čase z plánu.
  # Viac inštancií naraz: kým beží dlhý scraper, ďalšie spustenie ešte stihne zaradiť iné úlohy do fronty.
  $nastPlan = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -RunOnlyIfNetworkAvailable -MultipleInstances Parallel -ExecutionTimeLimit (New-TimeSpan -Hours 24)
  $akcia = New-ScheduledTaskAction -Execute $node -Argument "src\planovac.js" -WorkingDirectory $scraperDir
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 15)
  Register-ScheduledTask -TaskName "${predpona}planovac" -Action $akcia -Trigger $trigger -Settings $nastPlan -Principal $principal `
    -Description "Talira - plánovač nočných behov (plán v admine: Nastavenia → Nočný beh)" -Force | Out-Null
  Write-Host "Naplánované: ${predpona}planovac, každých 15 minút. Plán zmeníš v admine: Nastavenia → Nočný beh."
  return
}

if ($Automatika) {
  # Den = $null znamená každý deň. Zmeškaná úloha (vypnutý PC) sa spustí po zapnutí.
  $plan = @(
    @{ E = 'recheck';  Den = $null;       Cas = '09:00' }
    @{ E = 'sport';    Den = $null;       Cas = '09:15' }   # A3 Sport (Sport Vision je v nocny-beh.js vypnutý)
    @{ E = 'teta';     Den = 'Monday';    Cas = '12:00' }
    @{ E = 'notino';   Den = 'Monday';    Cas = '12:30' }
    @{ E = 'vivantis'; Den = 'Monday';    Cas = '13:00' }
    @{ E = 'pilulka';  Den = 'Monday';    Cas = '13:30' }
    @{ E = 'alza';     Den = 'Wednesday'; Cas = '11:00' }
  )
  if (-not $Nahlad) {
    Get-ScheduledTask | Where-Object { $_.TaskName -like $vzor } | ForEach-Object {
      Unregister-ScheduledTask -TaskName $_.TaskName -Confirm:$false
      Write-Host "Zrušená stará: $($_.TaskName)"
    }
  }
  foreach ($p in $plan) {
    $prvy = (Get-Date).Date.Add([timespan]::Parse($p.Cas))
    while ($prvy -le (Get-Date) -or ($p.Den -and $prvy.DayOfWeek -ne $p.Den)) { $prvy = $prvy.AddDays(1) }
    if (-not $Nahlad) {
      $trigger = if ($p.Den) { New-ScheduledTaskTrigger -Weekly -DaysOfWeek $p.Den -At $prvy } else { New-ScheduledTaskTrigger -Daily -At $prvy }
      Register-TaliraUloha $p.E $trigger
    }
    Write-Host ("{0}: {1,-9} prvý beh {2:yyyy-MM-dd HH:mm}, {3}" -f $(if ($Nahlad) { 'Náhľad' } else { 'Naplánované' }), $p.E, $prvy, $(if ($p.Den) { "každý týždeň ($($p.Den))" } else { 'každý deň' }))
  }
  return
}

$povolene = 'teta', 'notino', 'vivantis', 'alza', 'recheck', 'sport', 'pilulka'
foreach ($e in $Eshopy) { if ($e -notin $povolene) { throw "Neznámy e-shop '$e'. Povolené: $($povolene -join ', ')" } }

if ($Datum) { $zaciatok = [datetime]::ParseExact("$Datum $Cas", 'yyyy-MM-dd HH:mm', $null) }
else {
  $zaciatok = (Get-Date).Date.AddDays(1).Add([timespan]::Parse($Cas))   # najbližšia polnoc
  if ((Get-Date) -lt (Get-Date).Date.Add([timespan]::Parse($Cas))) { $zaciatok = (Get-Date).Date.Add([timespan]::Parse($Cas)) }
}
if ($zaciatok -le (Get-Date)) { throw "Čas štartu $zaciatok už uplynul." }

$start = $zaciatok
foreach ($e in $Eshopy) {
  $trigger = if ($Denne) { New-ScheduledTaskTrigger -Daily -At $start }
    elseif ($Tyzdenne) { New-ScheduledTaskTrigger -Weekly -DaysOfWeek $start.DayOfWeek -At $start }
    else { New-ScheduledTaskTrigger -Once -At $start }
  Register-TaliraUloha $e $trigger
  Write-Host ("Naplánované: {0,-10} {1:yyyy-MM-dd HH:mm}{2}" -f $e, $start, $(if ($Denne) { ' (každý deň)' } elseif ($Tyzdenne) { ' (každý týždeň)' } else { '' }))
  $start = $start.AddMinutes($Odstup)
}
Write-Host "`nLogy: $scraperDir\logs  |  Kontrola: .\scheduler\naplanuj.ps1 -Zoznam"
