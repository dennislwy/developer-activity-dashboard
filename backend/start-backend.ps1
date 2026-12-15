<#
.SYNOPSIS
Starts the Developer Activity Dashboard FastAPI backend server.

.PARAMETER BindHost
Interface address to bind Uvicorn to. Defaults to 127.0.0.1.

.PARAMETER Port
TCP port to listen on. Defaults to 8000.

.PARAMETER NoReload
Disable Uvicorn auto-reload.

.PARAMETER Migrate
Run Alembic migrations (alembic upgrade head) before starting the server.
#>
[CmdletBinding()]
param(
    [string]$BindHost = "127.0.0.1",
    [int]$Port = 8000,
    [switch]$NoReload,
    [switch]$Migrate
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command uv -ErrorAction SilentlyContinue)) {
    throw "uv was not found on PATH. Install uv before starting the backend."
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

    $uvicornArgs = @("run", "uvicorn", "app.main:app", "--host", $BindHost, "--port", "$Port")
    if (-not $NoReload) {
        $uvicornArgs += @("--reload", "--reload-dir", "app")
    }

    Write-Host "Starting backend API at http://${BindHost}:${Port} (Scalar: /scalar, Swagger: /docs)" -ForegroundColor Green
    & uv @uvicornArgs
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
