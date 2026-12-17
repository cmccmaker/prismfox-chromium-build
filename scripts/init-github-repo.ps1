param(
  [string]$RepoUrl = "https://github.com/cmccmaker/prismfox-chromium-build.git",
  [switch]$Push
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path ".git")) {
  git init -b main
  Write-Host "[init] Initialized standalone git repo in $root"
}

git add -A
$status = git status --porcelain
if ($status) {
  git commit -m "chore: initial PrismFox BSD-3-Clause Chromium build pipeline"
}

$existingRemote = git remote get-url origin 2>$null
if (-not $existingRemote) {
  git remote add origin $RepoUrl
} else {
  git remote set-url origin $RepoUrl
}

Write-Host "[init] Remote origin set to: $RepoUrl"
if ($Push) {
  git push -u origin main
} else {
  Write-Host "[init] Run again with -Push after creating the public GitHub repository."
}
