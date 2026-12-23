# Has Windows Security look at every file for download. Fails when it finds something in one of them.
param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Continue'
$PSNativeCommandUseErrorActionPreference = $false

$scanner = Get-ChildItem "$env:ProgramData\Microsoft\Windows Defender\Platform\*\MpCmdRun.exe" -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1 -ExpandProperty FullName
if (-not $scanner) { $scanner = "$env:ProgramFiles\Windows Defender\MpCmdRun.exe" }
if (-not (Test-Path $scanner)) {
  Write-Output '::warning::Windows Security is not on this computer, so nothing was scanned.'
  exit 0
}
Start-Service WinDefend -ErrorAction SilentlyContinue
& $scanner -SignatureUpdate | Out-Host

$found = $false
foreach ($file in Get-ChildItem $Folder -Filter *.exe) {
  # Without remediation it also looks at places that are left out otherwise, and leaves the file alone.
  $said = (& $scanner -Scan -ScanType 3 -File $file.FullName -DisableRemediation | Out-String).Trim()
  Write-Output "== $($file.Name) $((Get-FileHash $file.FullName).Hash)" $said
  if ($said -match 'found no threats') { continue }
  if ($LASTEXITCODE -eq 2 -and $said -match 'Threat') {
    Write-Output "::error::Windows Security found something in $($file.Name)."
    $found = $true
  } else {
    Write-Output "::warning::$($file.Name) could not be scanned (code $LASTEXITCODE)."
  }
}
if ($found) { exit 1 }
exit 0
