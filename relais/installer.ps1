# Fait demarrer le relais photo avec la session Windows, sans fenetre, et le lance maintenant.
# Pour l'enlever : supprimer "Relais photo Nutrition" du dossier Demarrage (Win+R, shell:startup).
$ici = $PSScriptRoot
$node = (Get-Command node).Source
$claude = (Get-Command claude).Source
$vbs = Join-Path $ici 'etat\demarrer.vbs'
New-Item -ItemType Directory -Force (Join-Path $ici 'etat') | Out-Null
@"
Set s = CreateObject("WScript.Shell")
s.Environment("Process")("RELAIS_CLAUDE") = "[""$($claude.Replace('\','/'))""]"
s.Run """$node"" ""$ici\relais.js""", 0, False
"@ | Out-File $vbs -Encoding Unicode
$lien = Join-Path ([Environment]::GetFolderPath('Startup')) 'Relais photo Nutrition.lnk'
$r = (New-Object -ComObject WScript.Shell).CreateShortcut($lien)
$r.TargetPath = "$env:WINDIR\System32\wscript.exe"
$r.Arguments = "`"$vbs`""
$r.Description = 'Relais photo de l''appli Nutrition et seances'
$r.Save()
& "$env:WINDIR\System32\wscript.exe" $vbs
Start-Sleep 3
"Demarrage : $(Test-Path $lien)"
Get-Content (Join-Path $ici 'etat\journal.txt') -Tail 2 -Encoding UTF8
