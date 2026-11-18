$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$R = 'C:\yumi\results'
$I = 'C:\yumi\input'
$log = Join-Path $R 'report.log'
function Log([string]$m) { Add-Content -LiteralPath $log -Value $m -Encoding UTF8 }
function Res([string]$name, [bool]$ok, [string]$detail) {
  $s = 'FAIL'
  if ($ok) { $s = 'PASS' }
  if ($detail) { Log ('RESULT ' + $s + ' ' + $name + ' - ' + $detail) } else { Log ('RESULT ' + $s + ' ' + $name) }
}
function Hide([string]$t) { return ($t -replace 'YUMI-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}', 'YUMI-<hidden>') }
function FirstLine([string]$t) { $x = ($t -split "`r?`n" | Where-Object { $_.Trim() -ne '' } | Select-Object -First 1); return [string]$x }
function Yumi { $o = & "$env:APPDATA\npm\yumi.cmd" @args 2>&1 | Out-String; return $o }
function JsonOf([string]$t) {
  $m = [regex]::Match($t, '(?s)\{.*\}')
  if (-not $m.Success) { return $null }
  try { return ($m.Value | ConvertFrom-Json) } catch { return $null }
}
function WaitFor([string]$name, [string]$text) {
  Log ('WAIT:' + $name + ' ' + $text)
  $flag = Join-Path $R ('go-' + $name + '.flag')
  $end = (Get-Date).AddMinutes(20)
  while (-not (Test-Path $flag)) {
    if ((Get-Date) -gt $end) { return $false }
    Start-Sleep -Seconds 2
  }
  return $true
}
if (Test-Path (Join-Path $R 'running.lock')) { exit }
New-Item -ItemType File -Path (Join-Path $R 'running.lock') | Out-Null
$gw = $null
try {
  Log ('== R46 sandbox start ' + (Get-Date -Format s) + ' ==')
  New-Item -ItemType Directory -Force -Path "$env:APPDATA\npm" | Out-Null
  $env:Path = "C:\yumi\node;$env:APPDATA\npm;" + $env:Path
  $reg = (Get-Content -LiteralPath "$I\registry.txt" -Raw).Trim()
  Log ('step: npm install -g yumi-ai  (from ' + $reg + ', empty npm cache, like a new customer; several minutes)...')
  $t0 = Get-Date
  $o = & 'C:\yumi\node\npm.cmd' install -g yumi-ai --prefix "$env:APPDATA\npm" --registry $reg --no-audit --no-fund 2>&1 | Out-String
  $secs = [int]((Get-Date) - $t0).TotalSeconds
  $installed = Test-Path "$env:APPDATA\npm\yumi.cmd"
  $iv = ''
  try { $iv = [string]((Get-Content -LiteralPath "$env:APPDATA\npm\node_modules\yumi-ai\package.json" -Raw | ConvertFrom-Json).version) } catch {}
  Res '1 npm install -g yumi-ai from npm (clean PC, no cache)' ($installed -and $iv -eq '1.0.0') ('yumi-ai@' + $iv + ', ' + [string]$secs + ' s')
  if (-not $installed) { Log $o.Substring([Math]::Max(0, $o.Length - 1500)); throw 'install failed' }

  $v = Yumi --version
  Res '2 version' ($v -match 'YUMI AI 1\.0\.0') (FirstLine $v)
  $l = Yumi licence
  Res '3 fresh install says Activate YUMI AI' ($l -match 'Activate YUMI AI')

  $keyFile = Join-Path $R 'key.txt'
  $key = ''
  if (Test-Path $keyFile) { $key = (Get-Content -LiteralPath $keyFile -Raw).Trim(); Remove-Item -LiteralPath $keyFile -Force }
  $a = Yumi activate $key
  $key = $null
  $activated = ($a -match 'YUMI AI is active' -or $a -match 'plan ends soon')
  Res '4 yumi activate on the real licence server (built-in k1/k2)' $activated (Hide (FirstLine $a))
  if (-not $activated) { Log (Hide $a) }
  Log (Hide (Yumi licence))

  $tok = -join ((1..32) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
  $mjs = "$env:APPDATA\npm\node_modules\yumi-ai\yumi.mjs"
  $gw = Start-Process -FilePath 'C:\yumi\node\node.exe' -ArgumentList @($mjs, 'gateway', 'run', '--port', '18790', '--allow-unconfigured', '--auth', 'token', '--token', $tok) -RedirectStandardOutput 'C:\yumi-gw.out' -RedirectStandardError 'C:\yumi-gw.err' -WindowStyle Hidden -PassThru
  $st = $null
  for ($i = 0; $i -lt 90 -and $null -eq $st; $i++) {
    Start-Sleep -Seconds 2
    $st = JsonOf (Yumi gateway call yumi.licence.status --url ws://127.0.0.1:18790 --token $tok --json)
    if ($null -ne $st -and $null -eq $st.allowed) { $st = $null }
  }
  $title = 'no answer'
  if ($null -ne $st) { $title = [string]$st.title }
  Res '5 gateway runs; dashboard licence status = active' ($null -ne $st -and $st.allowed -eq $true) $title
  $gl = ((Get-Content 'C:\yumi-gw.out', 'C:\yumi-gw.err' -ErrorAction SilentlyContinue) -join "`n")
  Res '6 gateway log shows the licence line' ($gl -match 'YUMI AI licence')
  try {
    Start-Process 'msedge.exe' ('http://127.0.0.1:18790/#token=' + $tok) -ErrorAction Stop
    Log 'INFO dashboard opened in the Sandbox Edge window (no lock screen while active)'
  } catch { Log ('INFO open this in the Sandbox browser: http://127.0.0.1:18790/#token=' + $tok) }

  if (WaitFor 'suspend' 'In YOUR admin panel: open the TEST licence -> On / off -> Suspended, reason Payment overdue -> Apply.') {
    $c = JsonOf (Yumi gateway call yumi.licence.check --url ws://127.0.0.1:18790 --token $tok --json)
    $msg = 'no answer'
    if ($null -ne $c) { $msg = [string]$c.message }
    Res '7 admin suspends -> YUMI locked with your reason' ($null -ne $c -and $c.code -eq 'suspended') $msg
    Log 'LOOK:lock Look at the Sandbox Edge window: the lock screen with your reason should show (click Check again if it is not there yet).'
    Start-Sleep -Seconds 3
  } else { Res '7 admin suspends' $false 'timed out waiting' }

  if (WaitFor 'allow' 'In YOUR admin panel: On / off -> On (active) -> Apply.') {
    $c2 = JsonOf (Yumi gateway call yumi.licence.check --url ws://127.0.0.1:18790 --token $tok --json)
    $t2 = 'no answer'
    if ($null -ne $c2) { $t2 = [string]$c2.title }
    Res '8 admin turns it on -> YUMI works again' ($null -ne $c2 -and $c2.allowed -eq $true) $t2
    Log 'LOOK:unlock Look at the Sandbox Edge window: click Check again -> the lock screen should disappear.'
    Start-Sleep -Seconds 3
  } else { Res '8 admin turns it on' $false 'timed out waiting' }

  $d = Yumi licence deactivate --yes
  Res '9 deactivate frees the seat' ($d -match 'seat is free') (FirstLine $d)
} catch {
  Log ('ERROR ' + $_.Exception.Message)
} finally {
  if ($null -ne $gw) { try { Stop-Process -Id $gw.Id -Force -ErrorAction SilentlyContinue } catch {} }
  $u = & 'C:\yumi\node\npm.cmd' uninstall -g --prefix "$env:APPDATA\npm" yumi-ai 2>&1 | Out-String
  Res '10 npm uninstall' (-not (Test-Path "$env:APPDATA\npm\yumi.cmd"))
  if (Test-Path (Join-Path $R 'key.txt')) { Remove-Item -LiteralPath (Join-Path $R 'key.txt') -Force }
  Log ('== R46 sandbox end ' + (Get-Date -Format s) + ' ==')
  New-Item -ItemType File -Path (Join-Path $R 'done.flag') -Force | Out-Null
  Remove-Item -LiteralPath (Join-Path $R 'running.lock') -Force -ErrorAction SilentlyContinue
}