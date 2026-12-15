<#
.SYNOPSIS
Starts the Developer Activity Dashboard backend API, GitLab sync worker, and React frontend together.

.DESCRIPTION
Launches all three local development services in one terminal and stops every
process tree (including Uvicorn reloader children and Node/esbuild processes)
when you press Ctrl+C or when any service exits unexpectedly.

.PARAMETER BackendHost
Interface address for the FastAPI backend. Defaults to 127.0.0.1.

.PARAMETER BackendPort
TCP port for the FastAPI backend. Defaults to 8000.

.PARAMETER FrontendHost
Interface address for the Vite frontend dev server. Defaults to 0.0.0.0 (reachable on LAN).

.PARAMETER FrontendPort
TCP port for the Vite frontend dev server. Defaults to 5173.

.PARAMETER NoReload
Disable Uvicorn auto-reload for the backend API.

.PARAMETER Migrate
Run Alembic migrations (alembic upgrade head) once before starting services.

.PARAMETER Install
Sync backend Python dependencies (uv sync) and install frontend dependencies (pnpm install) before starting.

.PARAMETER Open
Open the dashboard URL in the default browser when Vite starts.
#>
[CmdletBinding()]
param(
    [string]$BackendHost = "127.0.0.1",
    [int]$BackendPort = 8000,
    [string]$FrontendHost = "0.0.0.0",
    [int]$FrontendPort = 5173,
    [switch]$NoReload,
    [switch]$Migrate,
    [switch]$Install,
    [switch]$Open
)

$ErrorActionPreference = "Stop"

$repoRoot = $PSScriptRoot
$backendDir = Join-Path $repoRoot "backend"
$frontendDir = Join-Path $repoRoot "frontend"

$uvCmd = Get-Command uv -ErrorAction SilentlyContinue
if (-not $uvCmd) {
    throw "uv was not found on PATH. Install uv before running start_all.ps1."
}

$pnpmCmd = Get-Command pnpm -ErrorAction SilentlyContinue
if (-not $pnpmCmd) {
    throw "pnpm was not found on PATH. Install pnpm before running start_all.ps1."
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    throw "node was not found on PATH. Install Node.js before running start_all.ps1."
}

function Assert-PortAvailable {
    param(
        [Parameter(Mandatory = $true)]
        [int]$Port,
        [Parameter(Mandatory = $true)]
        [string]$ServiceName
    )

    $listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
    if ($listeners.Count -gt 0) {
        $ownerPids = ($listeners | Select-Object -ExpandProperty OwningProcess -Unique) -join ", "
        throw "Port $Port ($ServiceName) is already in use by PID $ownerPids. Stop the existing process or pass a different port."
    }
}

function Stop-ProcessTree {
    param(
        [Parameter(Mandatory = $true)]
        [int]$ProcessId,
        [Parameter(Mandatory = $true)]
        [string]$ServiceName
    )

    try {
        # Always collect lingering children even if the parent already exited on Ctrl+C.
        $children = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $ProcessId" -ErrorAction SilentlyContinue)
        $existing = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue

        if (-not $existing -and $children.Count -eq 0) {
            return
        }

        Write-Host "Stopping $ServiceName (PID $ProcessId)..." -ForegroundColor Yellow

        if ($existing) {
            # Terminate the entire process tree so Uvicorn reloaders and Vite/esbuild children do not linger.
            & taskkill.exe /PID $ProcessId /T /F 2>$null | Out-Null
            if (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue) {
                Stop-Process -Id $ProcessId -Force -ErrorAction SilentlyContinue
            }
        }

        foreach ($child in $children) {
            & taskkill.exe /PID $child.ProcessId /T /F 2>$null | Out-Null
            if (Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue) {
                Stop-Process -Id $child.ProcessId -Force -ErrorAction SilentlyContinue
            }
        }
    }
    catch {
        # Best-effort cleanup during shutdown.
    }
}

Assert-PortAvailable -Port $BackendPort -ServiceName "backend API"
Assert-PortAvailable -Port $FrontendPort -ServiceName "frontend dev server"

if (-not (Test-Path (Join-Path $backendDir ".env"))) {
    Write-Warning ".env not found in $backendDir. Copy .env.example to .env to customize settings."
}

$backendPython = Join-Path $backendDir ".venv\Scripts\python.exe"
if ($Install -or -not (Test-Path $backendPython)) {
    Write-Host "Syncing backend environment with uv..." -ForegroundColor Cyan
    Push-Location $backendDir
    try {
        & $uvCmd.Source sync
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }
    finally {
        Pop-Location
    }
}

if (-not (Test-Path $backendPython)) {
    throw "Backend Python interpreter not found at $backendPython. Run .\start_all.ps1 -Install first."
}

if ($Migrate) {
    Write-Host "Applying Alembic migrations..." -ForegroundColor Cyan
    Push-Location $backendDir
    try {
        & $backendPython -m alembic upgrade head
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }
    finally {
        Pop-Location
    }
}

if ($Install -or -not (Test-Path (Join-Path $frontendDir "node_modules"))) {
    Write-Host "Installing frontend dependencies with pnpm..." -ForegroundColor Cyan
    Push-Location $frontendDir
    try {
        & $pnpmCmd.Source install
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }
    finally {
        Pop-Location
    }
}

$viteEntry = Join-Path $frontendDir "node_modules\vite\bin\vite.js"
if (-not (Test-Path $viteEntry)) {
    throw "Vite binary not found at $viteEntry. Run .\start_all.ps1 -Install first."
}

$services = New-Object System.Collections.ArrayList

try {
    # Launch backend and worker directly from .venv\Scripts\python.exe to avoid concurrent `uv run`
    # lock contention and extra wrapper processes that can orphan children on Ctrl+C.
    $backendArgs = @("-m", "uvicorn", "app.main:app", "--host", $BackendHost, "--port", "$BackendPort")
    if (-not $NoReload) {
        # Watch only app/ so .venv bytecode and data/app.db writes from the worker do not trigger reload loops.
        $backendArgs += @("--reload", "--reload-dir", "app")
    }

    Write-Host "Starting backend API at http://${BackendHost}:${BackendPort} (Scalar: /scalar)..." -ForegroundColor Green
    $backendProc = Start-Process `
        -FilePath $backendPython `
        -ArgumentList $backendArgs `
        -WorkingDirectory $backendDir `
        -NoNewWindow `
        -PassThru
    [void]$services.Add([PSCustomObject]@{ Name = "backend"; Process = $backendProc })

    Write-Host "Starting GitLab sync worker..." -ForegroundColor Cyan
    $workerProc = Start-Process `
        -FilePath $backendPython `
        -ArgumentList @("-m", "app.worker_main") `
        -WorkingDirectory $backendDir `
        -NoNewWindow `
        -PassThru
    [void]$services.Add([PSCustomObject]@{ Name = "sync-worker"; Process = $workerProc })

    # Launch Vite directly through node.exe to avoid cmd.exe 'Terminate batch job (Y/N)?' prompts on Ctrl+C.
    $frontendArgs = @("`"$viteEntry`"", "--host", $FrontendHost, "--port", "$FrontendPort")
    if ($Open) {
        $frontendArgs += "--open"
    }

    $frontendDisplayHost = if ($FrontendHost -eq "0.0.0.0") { "127.0.0.1" } else { $FrontendHost }
    Write-Host "Starting frontend dev server at http://${frontendDisplayHost}:${FrontendPort} (bound to ${FrontendHost})..." -ForegroundColor Magenta
    $frontendProc = Start-Process `
        -FilePath $nodeCmd.Source `
        -ArgumentList $frontendArgs `
        -WorkingDirectory $frontendDir `
        -NoNewWindow `
        -PassThru
    [void]$services.Add([PSCustomObject]@{ Name = "frontend"; Process = $frontendProc })

    Write-Host ""
    Write-Host "All services started. Press Ctrl+C to stop frontend, backend, and sync worker." -ForegroundColor Green
    Write-Host "  Frontend : http://${frontendDisplayHost}:${FrontendPort} (bound to ${FrontendHost})" -ForegroundColor White
    Write-Host "  Backend  : http://${BackendHost}:${BackendPort} (Scalar: http://${BackendHost}:${BackendPort}/scalar)" -ForegroundColor White
    Write-Host ""

    while ($true) {
        foreach ($svc in $services) {
            if ($svc.Process.HasExited) {
                $exitCode = $svc.Process.ExitCode
                Write-Host ""
                Write-Host "Service '$($svc.Name)' exited unexpectedly with code $exitCode. Stopping all services..." -ForegroundColor Red
                exit $(if ($exitCode -ne 0) { $exitCode } else { 1 })
            }
        }
        Start-Sleep -Milliseconds 300
    }
}
finally {
    Write-Host ""
    Write-Host "Shutting down all services..." -ForegroundColor Yellow
    for ($i = $services.Count - 1; $i -ge 0; $i--) {
        $svc = $services[$i]
        Stop-ProcessTree -ProcessId $svc.Process.Id -ServiceName $svc.Name
    }
    Write-Host "All services stopped." -ForegroundColor Green
}
