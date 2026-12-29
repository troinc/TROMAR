# Ejecuta el runtime nativo real de TROMAR (Rust + wgpu PBR + Rapier3D)
param(
  [string]$Project = "juegos-exportados\Patio_de_Impactos.tromar",
  [switch]$HeadlessTest
)

$selfContained = "$env:USERPROFILE\.rustup\toolchains\stable-x86_64-pc-windows-gnu\lib\rustlib\x86_64-pc-windows-gnu\bin\self-contained"
if (Test-Path -LiteralPath $selfContained) {
  $env:PATH = "$selfContained;$env:PATH"
}

$root = Split-Path -Parent $PSScriptRoot
$rustDir = Join-Path $root "core-engine-rust"
$projPath = if ([System.IO.Path]::IsPathRooted($Project)) { $Project } else { Join-Path $root $Project }

Push-Location $rustDir
try {
  $args = @("+stable-x86_64-pc-windows-gnu", "run", "--release", "-p", "tromar-native", "--")
  if ($HeadlessTest) { $args += "--headless-test" }
  if (Test-Path -LiteralPath $projPath) { $args += $projPath }
  & cargo @args
} finally {
  Pop-Location
}
