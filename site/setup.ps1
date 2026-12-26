# Standstill setup, for Windows.
# It downloads Rayhunter from the EFF's GitHub page, checks the download, and runs the EFF's own installer on your hotspot.
# The download is deleted at the end.
& {
  $ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
  $test = [bool]$env:STANDSTILL_TEST
  $answers = New-Object System.Collections.Queue; if ($test) { $env:STANDSTILL_ANSWERS -split '\|' | ForEach-Object { $answers.Enqueue($_) } }
  function Ask($t) { if ($test) { Write-Host $t; if ($answers.Count) { return $answers.Dequeue() } throw 'No answer, so I stopped.' } Read-Host $t }
  function Bold($t) { Write-Host ''; Write-Host $t -ForegroundColor White }
  function Get-Page($u) { try { $c = (Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 6).Content; if ($c -is [byte[]]) { [Text.Encoding]::UTF8.GetString($c) } else { "$c" } } catch { $null } }
  # Lots of home routers live at the TP-Link's address too, and the installer must never run on one of those.
  # So look for two things Rayhunter's own installer relies on: the M7350's settings script, or its web command page.
  function Test-M7350($ip) {
    foreach ($p in 'js/settings.min.js', 'settings.min.js') { $r = Get-Page "http://$ip/$p"; if ($r -and $r -notmatch '^\s*<|<html|<!') { return $true } }
    try { $c = (Invoke-WebRequest -UseBasicParsing -Uri "http://$ip/cgi-bin/qcmap_web_cgi" -Method Post -Body '{"module":"webServer","action":0}' -TimeoutSec 6).Content; if ($c -is [byte[]]) { $c = [Text.Encoding]::UTF8.GetString($c) }; return ("$c" -match '^\s*\{[\s\S]*"result"') } catch { return $false }
  }
  $from = if ($env:STANDSTILL_FROM) { $env:STANDSTILL_FROM } else { 'https://github.com/EFForg/rayhunter/releases/latest/download' }
  $latest = if ($env:STANDSTILL_LATEST) { $env:STANDSTILL_LATEST } else { 'https://github.com/EFForg/rayhunter/releases/latest' }
  $wait = if ($env:STANDSTILL_WAIT) { [int]$env:STANDSTILL_WAIT } else { 3 }
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('standstill-' + [Guid]::NewGuid().ToString('N'))
  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    Bold 'Which hotspot do you have?'
    Write-Host '  1  Orbic RC400L'; Write-Host '  2  Kajeet RC400L (looks like the Orbic, from a school or library)'; Write-Host '  3  TP-Link M7350'
    do { $kind = Ask 'Type 1, 2 or 3' } until ($kind -in '1', '2', '3')
    $ip = if ($env:STANDSTILL_IP) { $env:STANDSTILL_IP } elseif ($kind -eq '3') { '192.168.0.1' } else { '192.168.1.1' }

    Bold 'Downloading Rayhunter from the EFF (about 20 MB)'
    New-Item -ItemType Directory -Path $tmp | Out-Null
    try { $q = [Net.WebRequest]::Create($latest); $q.Method = 'HEAD'; $q.UserAgent = 'standstill'; $a = $q.GetResponse(); $tag = $a.ResponseUri.Segments[-1].Trim('/'); $a.Close() } catch { throw "Can't reach GitHub. Check your internet, then paste the line again." }
    if ($tag -notmatch '^v\d') { throw "GitHub didn't say which version is newest. Try again in a few minutes." }
    $name = "rayhunter-$tag-windows-x86_64"; $zip = Join-Path $tmp 'r.zip'; $sha = Join-Path $tmp 'r.sha'
    try { Invoke-WebRequest -UseBasicParsing -Uri "$from/$name.zip" -OutFile $zip; Invoke-WebRequest -UseBasicParsing -Uri "$from/$name.zip.sha256" -OutFile $sha } catch { throw "The download didn't finish. Check your internet, then paste the line again." }
    # plain .NET here, because Get-FileHash and Expand-Archive go missing when this window was opened from a newer PowerShell
    $hasher = [Security.Cryptography.SHA256]::Create(); $got = [BitConverter]::ToString($hasher.ComputeHash([IO.File]::ReadAllBytes($zip))) -replace '-', ''
    if ($got -ne ((Get-Content $sha -Raw).Trim() -split '\s+')[0]) { throw "The download got damaged on the way, so I didn't use it. Paste the line again." }
    Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
    $exe = Get-ChildItem -Path (Join-Path $tmp $name) -Filter 'installer.*' -ErrorAction SilentlyContinue | Where-Object { $_.Extension -eq '.exe' -or ($test -and $_.Extension -eq '.cmd') } | Select-Object -First 1
    if (-not $exe) { throw "The installer isn't there. Windows Defender may have blocked it, or the EFF changed how Rayhunter is packed." }
    Write-Host "Downloaded $tag and checked it."

    Bold "Now join the hotspot's Wi-Fi on this computer"
    Write-Host "It has no internet, or very little. That's fine, stay on it."
    $odd = $false
    while ($true) {
      $said = Ask "Press Enter once you've joined"
      if ($kind -eq '3') {
        if ((Test-M7350 $ip) -or ($odd -and $said -ceq 'HOTSPOT')) { break }
        if ($null -ne (Get-Page "http://$ip/")) {
          Write-Host "Something answered, but it doesn't look like an M7350. It may be your home router, so I left it alone. Check which Wi-Fi you're on."
          Write-Host "Only if you're sure this is the hotspot, type HOTSPOT before you press Enter."; $odd = $true; continue
        }
      } elseif ("$(Get-Page "http://$ip/goform/GetLoginInfo")" -match 'retcode') { break }
      Write-Host "I can't see the hotspot yet. Check the Wi-Fi name, wait a few seconds, and try again."
    }

    $pass = '$m@rt$p0tc0nf!g'
    if ($kind -eq '1') { Bold "What's the hotspot's Wi-Fi password?"; Write-Host "If you've changed the admin password, use that one."; $pass = Ask 'Password'; if (-not $pass) { throw 'No password, so I stopped. Paste the line again when you have it.' } }

    Bold "Installing. Don't turn the hotspot off."
    Push-Location $exe.DirectoryName
    try { if ($kind -eq '3') { & $exe.FullName tplink --admin-ip $ip | Out-Host } else { & $exe.FullName orbic --admin-ip $ip --admin-password $pass | Out-Host } } finally { Pop-Location }
    if ($LASTEXITCODE -ne 0) { throw "The installer stopped. The usual reason is a wrong password. The lines above say more. It's safe to try again." }

    Bold 'Waiting for the hotspot to restart. Join its Wi-Fi again if it drops.'
    $port = if ($test) { '' } else { ':8080' }; $up = $false
    for ($i = 0; $i -lt 80 -and -not $up; $i++) { if ("$(Get-Page "http://$ip$port/api/qmdl-manifest")" -match '^\s*\{[\s\S]*"current_entry"') { $up = $true } else { Start-Sleep -Seconds $wait } }
    if ($up) { Write-Host ''; Write-Host 'Done. Your hotspot is listening for fake towers.' -ForegroundColor Green; Write-Host 'You can close this window and go back to the Standstill page.' }
    else { Write-Host "It's installed, but I couldn't reach it to check. Look for a green line across the top of its screen."; Write-Host "If it's there, you're done. If not, turn the hotspot off and on again." }
  } catch { Write-Host ''; Write-Host $_.Exception.Message -ForegroundColor Red; if ($test) { $global:StandstillFailed = $true } }
  finally { Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue }
}
