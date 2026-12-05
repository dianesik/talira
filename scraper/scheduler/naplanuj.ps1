# Naplánuje nočné scrapery v Plánovači úloh pre TENTO počítač a TOHO používateľa.
# Spustenie (PowerShell, nemusí byť ako správca):
#
#   .\scheduler\naplanuj.ps1                         # dnes o polnoci (najbližšia 00:00): Teta, Notino, Vivantis
#   .\scheduler\naplanuj.ps1 -Tyzdenne               # to isté, ale opakovane každý týždeň v ten istý deň
#   .\scheduler\naplanuj.ps1 -Datum 2026-12-07 -Cas 23:00 -Eshopy teta,notino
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
  [switch]$Zrus,
  [switch]$Zoznam
)

$ErrorActionPreference = 'Stop'
$predpona = 'Talira-'

if ($Zoznam) {
  Get-ScheduledTask | Where-Object { $_.TaskName -like "$predpona*" } |
    ForEach-Object { $i = $_ | Get-ScheduledTaskInfo; [pscustomobject]@{ Uloha = $_.TaskName; Stav = $_.State; Dalsi_start = $i.NextRunTime; Posledny_vysledok = $i.LastTaskResult } } |
    Format-Table -AutoSize
  return
}

if ($Zrus) {
  Get-ScheduledTask | Where-Object { $_.TaskName -like "$predpona*" } | ForEach-Object {
    Unregister-ScheduledTask -TaskName $_.TaskName -Confirm:$false
    Write-Host "Zrušená: $($_.TaskName)"
  }
  return
}

$scraperDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node -ErrorAction Stop).Source
$povolene = 'teta', 'notino', 'vivantis', 'alza', 'recheck'
foreach ($e in $Eshopy) { if ($e -notin $povolene) { throw "Neznámy e-shop '$e'. Povolené: $($povolene -join ', ')" } }

if ($Datum) { $zaciatok = [datetime]::ParseExact("$Datum $Cas", 'yyyy-MM-dd HH:mm', $null) }
else {
  $zaciatok = (Get-Date).Date.AddDays(1).Add([timespan]::Parse($Cas))   # najbližšia polnoc
  if ((Get-Date) -lt (Get-Date).Date.Add([timespan]::Parse($Cas))) { $zaciatok = (Get-Date).Date.Add([timespan]::Parse($Cas)) }
}
if ($zaciatok -le (Get-Date)) { throw "Čas štartu $zaciatok už uplynul." }

$pouzivatel = "$env:USERDOMAIN\$env:USERNAME"
$start = $zaciatok
foreach ($e in $Eshopy) {
  $akcia = New-ScheduledTaskAction -Execute $node -Argument "src\nocny-beh.js $e" -WorkingDirectory $scraperDir
  $trigger = if ($Tyzdenne) { New-ScheduledTaskTrigger -Weekly -DaysOfWeek $start.DayOfWeek -At $start } else { New-ScheduledTaskTrigger -Once -At $start }
  $nastavenia = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 12)
  $principal = New-ScheduledTaskPrincipal -UserId $pouzivatel -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName "$predpona$e" -Action $akcia -Trigger $trigger -Settings $nastavenia -Principal $principal `
    -Description "Talira - nočný scraper $e" -Force | Out-Null
  Write-Host ("Naplánované: {0,-10} {1:yyyy-MM-dd HH:mm}{2}" -f $e, $start, $(if ($Tyzdenne) { ' (každý týždeň)' } else { '' }))
  $start = $start.AddMinutes($Odstup)
}
Write-Host "`nLogy: $scraperDir\logs  |  Kontrola: .\scheduler\naplanuj.ps1 -Zoznam"
