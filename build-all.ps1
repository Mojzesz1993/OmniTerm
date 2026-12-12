param(
  [ValidateSet("current", "win", "linux", "mac", "all")]
  [string]$Target = "all",
  [switch]$Dir,
  [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
$env:NODE_OPTIONS = "--use-system-ca"

$nodeArgs = @("scripts/build-all.mjs", "--target=$Target")
if ($Dir) { $nodeArgs += "--dir" }
if ($SkipTests) { $nodeArgs += "--skip-tests" }

Write-Host "Running OmniTerm builder: node $($nodeArgs -join ' ')" -ForegroundColor Cyan
& node @nodeArgs
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}
