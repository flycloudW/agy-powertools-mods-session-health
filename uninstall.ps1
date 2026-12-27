Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PluginId = 'agy-powertools-mods-session-health'
$PluginDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\$PluginId"

if (Test-Path -LiteralPath $PluginDir) {
  Remove-Item -LiteralPath $PluginDir -Recurse -Force
  Write-Host "[ptmod-health] Removed plugin directory: $PluginDir"
} else {
  Write-Host "[ptmod-health] Plugin directory not found: $PluginDir"
}
