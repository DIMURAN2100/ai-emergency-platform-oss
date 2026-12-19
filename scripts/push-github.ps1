# First push to GitHub. Run from repo root: .\scripts\push-github.ps1

$ErrorActionPreference = "Continue"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "Checking gh auth..."
gh auth status 2>&1 | Out-Host
if ($LASTEXITCODE -ne 0) {
  Write-Host "Not logged in. Starting gh auth login (browser)..."
  gh auth login -h github.com -p https -w
  if ($LASTEXITCODE -ne 0) {
    Write-Host "gh auth login failed."
    exit 1
  }
}

$owner = (gh api user --jq .login).Trim()
if (-not $owner) {
  Write-Host "Cannot read GitHub username."
  exit 1
}

$repoName = "ai-emergency-platform"
$full = "$owner/$repoName"
Write-Host "Target repo: $full (private)"

gh repo view $full 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Creating repo and pushing..."
  gh repo create $repoName --private --source=. --remote=origin --push
} else {
  Write-Host "Repo exists. Pushing main..."
  $remotes = git remote
  if ($remotes -notcontains "origin") {
    git remote add origin "https://github.com/$full.git"
  } else {
    git remote set-url origin "https://github.com/$full.git"
  }
  git push -u origin main
}

if ($LASTEXITCODE -ne 0) {
  Write-Host "Push failed."
  exit 1
}

Write-Host "Done: https://github.com/$full"
Write-Host "Next: Cursor Automations -> select this repo -> paste .cursor/automation/AGENT_INSTRUCTIONS.md"
