# Creates (or refreshes) a Desktop shortcut that launches Woodshed from this checkout.
# The shortcut runs the built app in dist/, so run `npm run build` after code changes.
$root = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $electron)) { throw "Electron not installed; run npm install first ($electron)" }
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'Woodshed.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = $electron
$s.Arguments = '"' + $root + '"'
$s.WorkingDirectory = $root
$s.Description = 'Woodshed practice player'
$s.IconLocation = "$electron,0"
$s.Save()
Write-Output "Created $lnk"
