<#
.SYNOPSIS
Starts the standalone GitLab sync worker process.

.PARAMETER Migrate
Run Alembic migrations (alembic upgrade head) before starting the worker.
#>
[CmdletBinding()]
param(
    [switch]$Migrate
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    throw "uv was not found on PATH. Install uv before starting the sync worker."
}

Push-Location $PSScriptRoot
try {
    if (-not (Test-Path ".env")) {
        Write-Warning ".env not found in $PSScriptRoot. Copy .env.example to .env to customize settings."
    }

    if ($Migrate) {
        Write-Host "Applying Alembic migrations..." -ForegroundColor Cyan
        uv run alembic upgrade head
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }

    Write-Host "Starting GitLab sync worker (press Ctrl+C to stop)..." -ForegroundColor Green
    & uv run python -m app.worker_main
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
