# Arranca la UI Shell de TROMAR en modo desarrollo (http://localhost:1420)
$root = Split-Path -Parent $PSScriptRoot
Set-Location (Join-Path $root 'ui-shell')
if (-not (Test-Path 'node_modules')) { npm install }
npm run dev
