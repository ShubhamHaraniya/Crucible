# Crucible: one script from a fresh checkout to the app running in your browser.
#
#   powershell -ExecutionPolicy Bypass -File .\run.ps1            setup (first time) + publish + start
#   powershell -ExecutionPolicy Bypass -File .\run.ps1 -Eval      ...and run build.py eval first
#   powershell -ExecutionPolicy Bypass -File .\run.ps1 -Test      ...and run the backend tests first
#   powershell -ExecutionPolicy Bypass -File .\run.ps1 -SkipSetup just start the API and the UI
#
# Before the first run, put your Neon URLs in backend\.env (DATABASE_URL = pooled, DATABASE_URL_DIRECT = direct).
param([switch]$Eval, [switch]$Test, [switch]$SkipSetup)
$ErrorActionPreference = 'Stop'

$root    = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $root 'backend'
$ui      = Join-Path $root 'ui'
$py      = Join-Path $backend '.venv\Scripts\python.exe'
$envFile = Join-Path $backend '.env'

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Run($what) {
    & $what[0] $what[1..($what.Length - 1)]
    if ($LASTEXITCODE -ne 0) { Write-Host "Failed: $($what -join ' ')" -ForegroundColor Red; exit 1 }
}

Set-Location $backend

if (-not $SkipSetup) {
    # 1. Python environment, separate from conda base
    if (-not (Test-Path $py)) {
        Step 'Creating backend\.venv'
        Run @('python', '-m', 'venv', '.venv')
    }
    Step 'Installing backend dependencies'
    Run @($py, '-m', 'pip', 'install', '--upgrade', 'pip', '--quiet')
    Run @($py, '-m', 'pip', 'install', '-e', '.[dev]', '--quiet')

    # 2. .env: created from the example, secrets generated if empty, Neon URL must be real
    if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $backend '.env.example') $envFile }
    $lines = Get-Content $envFile
    $secret = { param($n) & $py -c "import os, base64; print(base64.b64encode(os.urandom($n)).decode())" }
    $changed = $false
    $lines = $lines | ForEach-Object {
        if ($_ -match '^MASTER_KEY=\s*$') { $changed = $true; "MASTER_KEY=$(& $secret 32)" }
        elseif ($_ -match '^JWT_SECRET=\s*$') { $changed = $true; "JWT_SECRET=$(& $secret 48)" }
        else { $_ }
    }
    if ($changed) { Set-Content $envFile $lines -Encoding utf8; Write-Host 'Generated MASTER_KEY / JWT_SECRET in backend\.env' }
    $dbLine = $lines | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -Last 1   # the app reads the last one
    if (-not $dbLine -or $dbLine -match 'ep-xxx' -or $dbLine -match 'user:pass') {
        Write-Host "`nbackend\.env still has the example DATABASE_URL." -ForegroundColor Yellow
        Write-Host 'Run "neon init" in backend (see README), or paste your Neon pooled URL into DATABASE_URL and the direct one'
        Write-Host 'into DATABASE_URL_DIRECT, then run this again.'
        exit 1
    }

    # 3. Every verified pack (first publish downloads the two embedding models); tables are migrated below
    Step 'Migrating the database'
    Run @($py, '-m', 'alembic', 'upgrade', 'head')
    Step 'Verifying and publishing question packs'
    Run @($py, 'build.py', 'publish')
    Step 'Creating the demo account (demo@crucible.dev / crucible-demo)'
    Run @($py, 'build.py', 'demo-user')

    # 4. UI dependencies (postinstall copies Pyodide into ui\public\pyodide)
    Step 'Installing UI dependencies'
    Set-Location $ui
    Run @('npm.cmd', 'install', '--no-fund', '--no-audit')
    Set-Location $backend
}

# Always bring the tables up to date (quick, and does nothing when they already are), so -SkipSetup after an
# update never starts the API against an older schema.
if ($SkipSetup) {
    Step 'Migrating the database'
    Run @($py, '-m', 'alembic', 'upgrade', 'head')
    # New UI packages (package.json changed since the last install): install them before starting
    $pkg = Join-Path $ui 'package.json'
    $stamp = Join-Path $ui 'node_modules\.package-lock.json'
    if (-not (Test-Path $stamp) -or (Get-Item $pkg).LastWriteTime -gt (Get-Item $stamp).LastWriteTime) {
        Step 'Installing new UI packages'
        Set-Location $ui
        Run @('npm.cmd', 'install', '--no-fund', '--no-audit')
        Set-Location $backend
    }
}

if ($Test) {
    Step 'Running backend tests (they create and delete dev users only)'
    Run @($py, '-m', 'pytest', '-q')
}
if ($Eval) {
    Step 'Evaluating hints on every planted bug (writes backend\eval-report.json)'
    Run @($py, 'build.py', 'eval')
}

# 5. Start the API and the UI in their own windows, then open the app
# An API still running from last time keeps port 8000, so a new one can't start and the old code keeps answering.
# Stop whatever is listening on the two ports first (only these two).
foreach ($port in 8000, 5173) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Write-Host "Stopping the old server on port $port (process $_)"; Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 1

Step 'Starting the API on http://localhost:8000 and the UI on http://localhost:5173'
Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command',
    "Set-Location '$backend'; & '$py' build.py serve"   # not plain uvicorn: see build.py (Windows event loop)
Start-Process powershell -ArgumentList '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command',
    "Set-Location '$ui'; npm.cmd run dev"
Start-Sleep -Seconds 6
Start-Process 'http://localhost:5173/signin'
Write-Host "`nDone. Click 'Try the demo account' (demo@crucible.dev / crucible-demo), or create an account with email." -ForegroundColor Green
Write-Host 'Close the two server windows to stop.'
