# Installs the released 1.2.0, the last one that was built and installed in another way, then this version over it, and checks that the library survives,
# the old program is gone, and the new one works and uninstalls cleanly. In between it updates the
# latest release to this version.
param([Parameter(Mandatory)] [string] $Setup)
$ErrorActionPreference = 'Stop'

$failed = [Collections.Generic.List[string]]::new() # goes on after a failure, so that one run shows them all
function Check($ok, $what) { if ($ok) { Write-Host "ok: $what" } else { Write-Host "::error::FAILED: $what"; $failed.Add($what) } }
# The first start on a new computer can take a while, so this looks again until it's true.
function Await([scriptblock] $test, $what, $seconds = 45) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $test) -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 300 }
  Check (& $test) $what
}
# Up to 2.0 the app was called Prompt Vault.
function Running { @(Get-Process 'Ambren', 'Prompt Vault' -ErrorAction SilentlyContinue) }
function AtLogin { (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).'com.promptvault.app' }
# Looks for the app's own window: it also has helper windows that nobody sees but Windows calls visible.
Add-Type -Namespace W -Name V -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(IntPtr c, string t); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);'
function Shown { @('Ambren', 'Prompt Vault' | Where-Object { [W.V]::IsWindowVisible([W.V]::FindWindow([IntPtr]::Zero, $_)) }).Count -gt 0 }
function Installed { @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.DisplayName -like 'Prompt Vault*' -or $_.DisplayName -like 'Ambren*' }) }
$sh = New-Object -ComObject WScript.Shell
function Shortcuts { @(Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu", ([Environment]::GetFolderPath('Desktop')) -Recurse -Include 'Prompt Vault*.lnk', 'Ambren*.lnk') }
function CheckShortcuts {
  $links = @(Shortcuts)
  Check ($links.Count -eq 2) "two shortcuts ($($links.Name -join ', '))"
  foreach ($l in $links) {
    $to = $sh.CreateShortcut($l.FullName)
    Check ($l.Name -eq 'Ambren.lnk' -and $to.TargetPath -eq $new -and $to.WorkingDirectory -eq (Split-Path $new)) "$($l.FullName) opens this version"
  }
}

$old = "$env:RUNNER_TEMP\old-setup.exe"
Invoke-WebRequest 'https://github.com/Y0SK4R/prompt-vault/releases/download/v1.2.0/Prompt-Vault-Setup-1.2.0.exe' -OutFile $old
Start-Process $old '/S' -Wait
$id = '58f59138-6ca6-5267-99fd-b0148280d325' # the same as in installer.nsh
$oldExe = (Get-ItemProperty "HKCU:\Software\$id").InstallLocation + '\Prompt Vault.exe'
Check (Test-Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$id") '1.2.0 is registered'
Write-Host $oldExe
Check (Test-Path $oldExe) '1.2.0 is installed'

# Use it for a moment, with a library that is easy to recognize, and leave it running.
$data = "$env:APPDATA\Prompt Vault"
New-Item $data -ItemType Directory -Force | Out-Null
$library = '{"version":1,"categories":[{"id":"c","name":"Workflow","color":"teal"}],"prompts":[{"id":"keep","title":"Keep me","content":"Important","categoryId":"c","createdAt":1,"updatedAt":2},{"id":"l","kind":"link","url":"https://uiverse.io/","title":"Uiverse","linkType":"ui"}],"settings":{"launchAtLogin":true}}'
[IO.File]::WriteAllText("$data\library.json", $library)
Start-Process $oldExe
Await { @(Running).Count -gt 0 } '1.2.0 is running'
Await { Test-Path "$data\Code Cache" } '1.2.0 made its caches'
Start-Sleep 4

Start-Process $Setup '/S' -Wait
$new = "$env:LOCALAPPDATA\Ambren\Ambren.exe"
Check (Test-Path $new) 'this version is installed'
Check (-not (Test-Path $oldExe)) '1.2.0 is gone'
$entries = @(Installed)
Check ($entries.Count -eq 1) "one entry in Installed Apps ($($entries.DisplayName -join ', '))"
Check ((Get-Content "$data\library.json" -Raw) -match 'Keep me') 'the library is still there'

CheckShortcuts

Start-Process $new
Await { (AtLogin) -eq "`"$new`" --hidden" } 'open at login points to this version'
Start-Sleep 3
$lib = Get-Content "$data\library.json" -Raw | ConvertFrom-Json
Check (($lib.prompts | Where-Object id -eq 'keep').content -eq 'Important') 'the prompt survived'
Check (($lib.prompts | Where-Object id -eq 'l').url -eq 'https://uiverse.io/') 'the link survived'
Check (-not (Test-Path "$data\Code Cache")) 'the old caches are cleared'

function Uninstall {
  Start-Process (Join-Path (Split-Path $new) 'uninstall.exe') '/S' -Wait
  Await { -not (Test-Path $new) } 'it uninstalls'
  Check (Test-Path "$data\library.json") 'uninstalling keeps the library'
  Check (@(Shortcuts).Count -eq 0) 'and takes its shortcuts away'
  Check (-not (AtLogin)) 'and no longer opens at login'
}
Uninstall

# From the latest release, the way the app updates itself while nobody is using it.
$page = Invoke-WebRequest 'https://github.com/Y0SK4R/prompt-vault/releases/latest'
$latest = $page.BaseResponse.RequestMessage.RequestUri.Segments[-1].TrimStart('v')
$last = "$env:RUNNER_TEMP\last-setup.exe"
$oldName = [version] $latest -lt [version] '2.1.0'
$file = if ($oldName) { "Prompt-Vault-Setup-$latest.exe" } else { "Ambren-Setup-$latest.exe" }
$lastExe = if ($oldName) { "$env:LOCALAPPDATA\Prompt Vault\Prompt Vault.exe" } else { $new }
Invoke-WebRequest "https://github.com/Y0SK4R/prompt-vault/releases/download/v$latest/$file" -OutFile $last
Start-Process $last '/S' -Wait
Check ((Get-Item $lastExe).VersionInfo.ProductVersion -like "$latest*") "the latest release, $latest, is installed"
Start-Process $lastExe
Await { @(Running).Count -eq 1 } "$latest is running"
Await { Shown } 'with its window'
Await { (AtLogin) -eq "`"$lastExe`" --hidden" } 'and opens at login'
Start-Sleep 5
# Not -Wait: that also waits for the app it opens.
$before = Get-Date
$setupRun = Start-Process $Setup '/S', '/UPDATE', '/R', '/ARGS', '--hidden' -PassThru
Check ($setupRun.WaitForExit(90000)) 'the silent update ends'
$version = (Get-Item $Setup).VersionInfo.ProductVersion
Check ((Get-Item $new).VersionInfo.ProductVersion -eq $version) "it is now $version"
Await { $r = @(Running); $r.Count -eq 1 -and $r[0].StartTime -gt $before } 'the app is back after a silent update'
Start-Sleep 8
Check (-not (Shown)) 'without showing its window'
Check (@(Installed).Count -eq 1) 'still one entry in Installed Apps'
Check (-not $oldName -or -not (Test-Path $lastExe)) 'nothing is left of the old name'
CheckShortcuts
Check ((Get-Content "$data\library.json" -Raw) -match 'Keep me') 'the library is still there after the update'
Check ((AtLogin) -eq "`"$new`" --hidden") 'it still opens at login'

$size = (Get-ChildItem (Split-Path $new) -Recurse | Measure-Object Length -Sum).Sum / 1MB
Write-Host ('Installed size: {0:N1} MB' -f $size)
Check ($size -lt 25) 'it is small'

Uninstall
if ($failed.Count) { throw "FAILED: $($failed -join '; ')" }
