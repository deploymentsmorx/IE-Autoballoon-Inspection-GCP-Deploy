# Build AutoBalloon Windows installer (Next / Next / Finish) and desktop shortcut
# Requires: Rust, Node, VS Build Tools (C++), WebView2 Runtime
param(
  [string]$ApiUrl = "http://100.51.165.76:19686"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

$cargoBin = "$env:USERPROFILE\.cargo\bin"
$vs = "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools"
$msvcRoot = "$vs\VC\Tools\MSVC\14.44.35207"
$sdkRoot = "C:\Program Files (x86)\Windows Kits\10"
$sdk = "10.0.26100.0"

if (-not (Test-Path "$msvcRoot\bin\Hostx64\x64\link.exe")) {
  Write-Error "MSVC link.exe not found. Install VS Build Tools with Desktop C++ workload."
}

$env:Path = "$cargoBin;$msvcRoot\bin\Hostx64\x64;$sdkRoot\bin\$sdk\x64;" + $env:Path
$env:LIB = "$msvcRoot\lib\x64;$sdkRoot\Lib\$sdk\um\x64;$sdkRoot\Lib\$sdk\ucrt\x64"
$env:INCLUDE = "$msvcRoot\include;$sdkRoot\Include\$sdk\ucrt;$sdkRoot\Include\$sdk\um;$sdkRoot\Include\$sdk\shared;$sdkRoot\Include\$sdk\winrt"
$env:CARGO_TARGET_DIR = Join-Path $Root "src-tauri\target"

Set-Location $Root

Write-Host "VITE_API_URL = $ApiUrl"
Write-Host "VITE_TABLET_CLIENT = (unset — full AutoBalloon installer)"
$env:VITE_API_URL = $ApiUrl.TrimEnd("/")
Remove-Item Env:VITE_TABLET_CLIENT -ErrorAction SilentlyContinue
npx tauri build

$bundleDir = Join-Path $env:CARGO_TARGET_DIR "release\bundle\nsis"
$setup = Get-ChildItem $bundleDir -Filter "*-setup.exe" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $setup) {
  Write-Error "NSIS installer was not created in $bundleDir"
}

$outDir = Join-Path $Root "dist-desktop"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
Get-ChildItem $outDir -File | Remove-Item -Force
$dest = Join-Path $outDir "AutoBalloon-Setup.exe"
Copy-Item $setup.FullName $dest -Force
Write-Host "Built installer: $dest"
