# Builds an Inno Setup 6 installer (release.yml for the server, obs-plugin.yml for the plugin):
#
#   pwsh packaging/windows/build-installer.ps1 packaging\windows\texte-distant.iss AppVersion=1.2.3
#
# Each NAME=value after the script becomes /DNAME=value. Inno Setup is installed if missing.
param(
  [Parameter(Mandatory = $true)][string]$Script,
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Defines = @()
)
$ErrorActionPreference = 'Stop'
$iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (-not (Test-Path $iscc)) { choco install innosetup --no-progress -y }
& $iscc /Qp @($Defines | ForEach-Object { "/D$_" }) $Script
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
