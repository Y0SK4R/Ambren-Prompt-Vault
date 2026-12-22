# Installs the released 1.2.0, then this version over it, and checks that the library survives,
# the old program is gone, and the new one works and uninstalls cleanly.
param([Parameter(Mandatory)] [string] $Setup)
$ErrorActionPreference = 'Stop'

function Check($ok, $what) { if (-not $ok) { throw "FAILED: $what" }; Write-Host "ok: $what" }
function Installed { @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object { $_.DisplayName -like 'Prompt Vault*' }) }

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
Start-Sleep 8
Check (@(Get-Process 'Prompt Vault' -ErrorAction SilentlyContinue).Count -gt 0) '1.2.0 is running'
Check (Test-Path "$data\Code Cache") '1.2.0 made its caches'

Start-Process $Setup '/S' -Wait
$new = "$env:LOCALAPPDATA\Prompt Vault\Prompt Vault.exe"
Check (Test-Path $new) 'this version is installed'
Check (-not (Test-Path $oldExe)) '1.2.0 is gone'
$entries = Installed
Check ($entries.Count -eq 1) "one entry in Installed Apps ($($entries.DisplayName -join ', '))"
Check ((Get-Content "$data\library.json" -Raw) -match 'Keep me') 'the library is still there'

$sh = New-Object -ComObject WScript.Shell
$links = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu", ([Environment]::GetFolderPath('Desktop')) -Recurse -Filter 'Prompt Vault*.lnk'
Check ($links.Count -gt 0) 'there are shortcuts'
foreach ($l in $links) { Check ($sh.CreateShortcut($l.FullName).TargetPath -eq $new) "$($l.FullName) opens this version" }

Start-Process $new
Start-Sleep 8
$lib = Get-Content "$data\library.json" -Raw | ConvertFrom-Json
Check (($lib.prompts | Where-Object id -eq 'keep').content -eq 'Important') 'the prompt survived'
Check (($lib.prompts | Where-Object id -eq 'l').url -eq 'https://uiverse.io/') 'the link survived'
Check (-not (Test-Path "$data\Code Cache")) 'the old caches are cleared'
$run = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').'com.promptvault.app'
Check ($run -eq "`"$new`" --hidden") "open at login points to this version ($run)"

# The way the app updates itself while nobody is using it. Not -Wait: that also waits for the app it opens.
$before = Get-Date
$setupRun = Start-Process $Setup '/S', '/UPDATE', '/R', '/ARGS', '--hidden' -PassThru
Check ($setupRun.WaitForExit(90000)) 'the silent update ends'
Start-Sleep 6
$running = @(Get-Process 'Prompt Vault' -ErrorAction SilentlyContinue)
Check ($running.Count -eq 1 -and $running[0].StartTime -gt $before) 'the app is back after a silent update'
Check ($running[0].MainWindowHandle -eq 0) 'without showing its window'
Check ((Installed).Count -eq 1) 'still one entry in Installed Apps'
Check ((Get-Content "$data\library.json" -Raw) -match 'Keep me') 'the library is still there after the update'
Check ((Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run').'com.promptvault.app' -eq "`"$new`" --hidden") 'it still opens at login'

$size = (Get-ChildItem (Split-Path $new) -Recurse | Measure-Object Length -Sum).Sum / 1MB
Write-Host ('Installed size: {0:N1} MB' -f $size)
Check ($size -lt 25) 'it is small'

Start-Process "$env:LOCALAPPDATA\Prompt Vault\uninstall.exe" '/S' -Wait
Start-Sleep 5
Check (-not (Test-Path $new)) 'it uninstalls'
Check (Test-Path "$data\library.json") 'uninstalling keeps the library'
