Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PluginId = 'agy-powertools-mods-session-health'
$SourceRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetDir = Join-Path $env:USERPROFILE ".gemini\config\plugins\$PluginId"

$RuntimePaths = @(
  'plugin.json',
  'LICENSE',
  'README.md',
  'assets',
  'lib',
  'sidecars'
)

New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null

foreach ($rel in $RuntimePaths) {
  $src = Join-Path $SourceRoot $rel
  if (-not (Test-Path -LiteralPath $src)) {
    throw "Missing required plugin asset: $rel"
  }
  $dst = Join-Path $TargetDir $rel
  if (Test-Path -LiteralPath $src -PathType Container) {
    New-Item -ItemType Directory -Path $dst -Force | Out-Null
    Get-ChildItem -LiteralPath $src -Recurse -File | ForEach-Object {
      $subRel = $_.FullName.Substring($src.Length).TrimStart('\', '/')
      $outFile = Join-Path $dst $subRel
      New-Item -ItemType Directory -Path (Split-Path -Parent $outFile) -Force | Out-Null
      Copy-Item -LiteralPath $_.FullName -Destination $outFile -Force
    }
  } else {
    Copy-Item -LiteralPath $src -Destination $dst -Force
  }
}

Write-Host "[ptmod-health] Installed to $TargetDir"
Write-Host "[ptmod-health] Read-only monitor: writes zero user data; requires Antigravity running with --remote-debugging-port=0 (shared with Agy Powertools)."
