// The Windows one-line installer, served at /install/windows.ps1 (src/app/install/windows.ps1/route.ts).
// People run:  irm https://stakethread.mldynamic.com/install/windows.ps1 | iex
// It fetches the latest installer straight from GitHub Releases with PowerShell, checks its SHA-512 against the
// release's latest.yml, installs for the current user only (no admin prompt) and opens the app.
// Keep it PowerShell 5.1 compatible (Windows 10 ships 5.1). No backticks or "${" in here: this is a JS template.
export const WINDOWS_INSTALLER = String.raw`# Stakethread for firms: desktop app installer for CA and CS firms (Windows 10 and 11).
# Run in PowerShell:  irm https://stakethread.mldynamic.com/install/windows.ps1 | iex
# What it does: downloads the latest installer from GitHub Releases, checks its SHA-512, installs it for you
# only (no admin rights needed) and opens the app. Source: https://stakethread.mldynamic.com/desktop

& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }

  if ([Environment]::OSVersion.Platform -ne 'Win32NT') { Write-Host 'This installer is for Windows. On a Mac or Linux run: curl -fsSL https://stakethread.mldynamic.com/install.sh | sh'; return }
  if (-not [Environment]::Is64BitOperatingSystem) { Write-Host 'Stakethread for firms needs 64-bit Windows.'; return }

  $base = 'https://github.com/varshinicb1/india-captable-governance/releases/latest/download'
  Write-Host ''
  Write-Host 'Installing Stakethread for firms...' -ForegroundColor Cyan

  $yml = Invoke-WebRequest -UseBasicParsing -Uri ($base + '/latest.yml')
  $text = $yml.Content
  if ($text -is [byte[]]) { $text = [Text.Encoding]::UTF8.GetString($text) }
  $version = ([regex]'(?m)^version:\s*(\S+)').Match($text).Groups[1].Value
  $file = ([regex]'(?m)^path:\s*(\S+)').Match($text).Groups[1].Value
  $expected = ([regex]'(?m)^sha512:\s*(\S+)').Match($text).Groups[1].Value
  if (-not $file -or -not $expected) { throw 'Could not read the latest release. Try again in a minute.' }

  $out = Join-Path ([IO.Path]::GetTempPath()) ('Stakethread-Firms-Setup-' + [Guid]::NewGuid().ToString('N') + '.exe')
  Write-Host ('Downloading version ' + $version + ' (about 120 MB)...')
  Invoke-WebRequest -UseBasicParsing -Uri ($base + '/' + $file) -OutFile $out

  $sha = [Security.Cryptography.SHA512]::Create()
  $stream = [IO.File]::OpenRead($out)
  try { $actual = [Convert]::ToBase64String($sha.ComputeHash($stream)) } finally { $stream.Dispose(); $sha.Dispose() }
  if ($actual -ne $expected) {
    Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
    throw 'The download did not match the published checksum, so nothing was installed. Try again, or download from https://stakethread.mldynamic.com/desktop'
  }
  Write-Host 'Checksum OK. Installing for this Windows user...'

  # Stop a running copy so the files can be replaced.
  Get-Process -Name 'Stakethread for firms' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  $p = Start-Process -FilePath $out -ArgumentList '/S' -PassThru -Wait
  Remove-Item -LiteralPath $out -Force -ErrorAction SilentlyContinue
  if ($p.ExitCode -ne 0) { throw ('The installer stopped with code ' + $p.ExitCode + '.') }

  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\stakethread-firm-desktop\Stakethread for firms.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Stakethread for firms\Stakethread for firms.exe')
  )
  $exe = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if ($exe) { Start-Process -FilePath $exe }
  Write-Host ''
  Write-Host ('Stakethread for firms ' + $version + ' is installed. Find it in the Start menu; it updates itself.') -ForegroundColor Green
}
`;
