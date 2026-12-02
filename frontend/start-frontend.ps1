<#
.SYNOPSIS
Starts the Developer Activity Dashboard React frontend Vite dev server.

.PARAMETER BindHost
Interface address to bind Vite to. Defaults to 127.0.0.1.

.PARAMETER Port
TCP port to listen on. Defaults to 5173.

.PARAMETER Install
Run pnpm install before starting the dev server.

.PARAMETER Open
Open the dashboard in the default browser when Vite starts.
#>
[CmdletBinding()]
param(
    [string]$BindHost = "127.0.0.1",
    [int]$Port = 5173,
    [switch]$Install,
    [switch]$Open
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    throw "pnpm was not found on PATH. Install pnpm before starting the frontend."
}

Push-Location $PSScriptRoot
try {
    if ($Install -or -not (Test-Path "node_modules")) {
        Write-Host "Installing frontend dependencies with pnpm..." -ForegroundColor Cyan
        pnpm install
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }

    $viteArgs = @("exec", "vite", "--host", $BindHost, "--port", "$Port")
    if ($Open) {
        $viteArgs += "--open"
    }

    Write-Host "Starting frontend dev server at http://${BindHost}:${Port} (API proxy: http://127.0.0.1:8000)" -ForegroundColor Green
    & pnpm @viteArgs
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
