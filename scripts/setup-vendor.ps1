# ============================================================
# setup-vendor.ps1 - install microsoft/vscode as a git submodule (idempotent)
#
#   - shallow + blob:none partial clone (blobs fetched on demand)
#   - sparse checkout limited to vs/base + platform/instantiation + platform/registry
#   - pinned at tag 1.109.5
#   - network: tries github.com directly first, falls back to the G1_GIT_PROXY
#     prefix (default https://ghfast.top/) for networks where github git access is blocked
#
# NOTE: sparse-checkout config lives in .git/info and is NOT shared via
# .gitmodules, so teammates/CI must run this script (npm run setup) instead
# of plain `git submodule update --init`.
# ============================================================

$ErrorActionPreference = 'Stop'

# Derive the repo root from the script location. This .ps1 is ASCII-only on
# purpose: PowerShell 5.1 reads BOM-less scripts as ANSI and would mangle a
# hardcoded CJK path into a different directory name.
$Repo      = Split-Path -Parent $PSScriptRoot
$Vendor    = Join-Path $Repo 'vendor\vscode'
$Tag       = '1.109.5'
$DirectUrl = 'https://github.com/microsoft/vscode.git'
$Git       = 'C:\app\Git\cmd\git.exe'
$ProxyPrefix = if ($env:G1_GIT_PROXY) { $env:G1_GIT_PROXY } else { 'https://ghfast.top/' }

# ---- preflight: git (not on PATH here; fall back to PATH if present) ----
if (-not (Test-Path $Git)) {
    $which = Get-Command git -ErrorAction SilentlyContinue
    if ($which) { $Git = $which.Source }
    else { throw 'git.exe not found - install Git for Windows or fix C:\app\Git\cmd\git.exe' }
}

# ---- preflight: host Node >= 20.19 (Vite 8 requirement) ----
$nodeVer = & node -v
if ($LASTEXITCODE -ne 0) { throw 'node not found - install Node.js >= 20.19' }
$m = [regex]::Match($nodeVer, '^v(\d+)\.(\d+)')
if (-not $m.Success) { throw "cannot parse node version: $nodeVer" }
$major = [int]$m.Groups[1].Value; $minor = [int]$m.Groups[2].Value
if ($major -lt 20 -or ($major -eq 20 -and $minor -lt 19)) {
    throw "host Node $nodeVer too old - Vite 8 requires >= 20.19"
}
Write-Host "[setup-vendor] node $nodeVer OK, git: $Git"

# ---- network ladder: direct/proxy x blob-filter/no-filter, with low-speed abort ----
# A plain reachability probe is not enough: github.com can accept small requests
# and then stall on bulk transfer (throttling). Every network-using git invocation
# therefore gets http.lowSpeedLimit so a stalled transfer aborts instead of hanging.
$ProxyUrl = $ProxyPrefix + $DirectUrl
$LowSpeed = @('-c', 'http.lowSpeedLimit=1000', '-c', 'http.lowSpeedTime=45', '-c', 'http.connectTimeout=10')

if (-not (Test-Path (Join-Path $Vendor '.git'))) {
    $cloned = $false
    foreach ($url in @($DirectUrl, $ProxyUrl)) {
        foreach ($useFilter in @($true, $false)) {
            if ($env:G1_GIT_FORCE_PROXY -and $url -eq $DirectUrl) { continue }
            if (Test-Path $Vendor) { Remove-Item -Recurse -Force $Vendor -ErrorAction SilentlyContinue }
            $filterArg = if ($useFilter) { @('--filter=blob:none') } else { @() }
            Write-Host "[setup-vendor] clone $url (blob-filter=$useFilter) ..."
            & $Git @LowSpeed clone --depth 1 --no-checkout @filterArg $url $Vendor
            if ($LASTEXITCODE -eq 0) { $cloned = $true; $FetchUrl = $url; break }
            Write-Host '[setup-vendor] clone attempt failed, trying next fallback'
        }
        if ($cloned) { break }
    }
    if (-not $cloned) { throw "git clone failed on every mirror - check network or set G1_GIT_PROXY" }
} else {
    Write-Host '[setup-vendor] vendor/vscode already exists, reusing'
    $FetchUrl = $DirectUrl
}

# ---- 2. register submodule entry in parent repo (.gitmodules) - idempotent ----
& $Git -C $Repo config -f .gitmodules submodule.vendor/vscode.path vendor/vscode
& $Git -C $Repo config -f .gitmodules submodule.vendor/vscode.url $DirectUrl
& $Git -C $Repo config -f .gitmodules submodule.vendor/vscode.shallow true

# ---- 3. sparse patterns (classic config + .git/info/sparse-checkout: works on unborn HEAD,
#        and checkout then fetches blobs only for these paths in a partial clone) ----
# leading "/" marks single files / root-anchored entries in no-cone mode
$patterns = @(
    '/src/vs/base',
    '/src/vs/platform/instantiation',
    '/src/vs/platform/registry',
    '/src/vs/nls.ts',
    '/src/typings',
    '/LICENSE.txt'
)
& $Git -C $Vendor config core.sparseCheckout true
if ($LASTEXITCODE -ne 0) { throw 'git config core.sparseCheckout failed' }
$infoDir = Join-Path $Vendor '.git\info'
if (-not (Test-Path $infoDir)) { New-Item -ItemType Directory -Force $infoDir | Out-Null }
Set-Content -Path (Join-Path $infoDir 'sparse-checkout') -Value $patterns -Encoding ASCII

# ---- 4. pin tag (fetch via origin first, then the mirror ladder) ----
$hasTag = & $Git -C $Vendor tag -l $Tag
if (-not $hasTag) {
    $originUrl = & $Git -C $Vendor remote get-url origin
    if ($LASTEXITCODE -ne 0) { $originUrl = $null }
    $urls = @($originUrl, $DirectUrl, $ProxyUrl) | Where-Object { $_ } | Select-Object -Unique
    $fetched = $false
    foreach ($url in $urls) {
        Write-Host "[setup-vendor] fetching tag $Tag from $url ..."
        & $Git @LowSpeed -C $Vendor fetch --depth 1 $url "refs/tags/${Tag}:refs/tags/${Tag}"
        if ($LASTEXITCODE -eq 0) { $fetched = $true; break }
        Write-Host '[setup-vendor] fetch attempt failed, trying next mirror'
    }
    if (-not $fetched) { throw "fetch tag $Tag failed on every mirror" }
}
& $Git @LowSpeed -C $Vendor checkout --detach $Tag
if ($LASTEXITCODE -ne 0) { throw "checkout $Tag failed (blob fetch during checkout may have stalled - retry npm run setup)" }

# ---- 5. verify required files ----
$required = @(
    'src/vs/base/common/event.ts',
    'src/vs/base/common/lifecycle.ts',
    'src/vs/base/common/async.ts',
    'src/vs/platform/instantiation/common/instantiationService.ts',
    'src/vs/platform/instantiation/common/instantiation.ts',
    'src/vs/platform/registry/common/platform.ts',
    'src/vs/base/parts/ipc/common/ipc.ts',
    'src/vs/base/parts/ipc/electron-main/ipc.electron.ts',
    'src/vs/base/parts/ipc/electron-browser/ipc.electron.ts',
    'LICENSE.txt'
)
$missing = @()
foreach ($f in $required) {
    if (-not (Test-Path (Join-Path $Vendor $f))) { $missing += $f }
}
if ($missing.Count -gt 0) {
    throw ("missing files after sparse checkout:`n" + ($missing -join "`n"))
}
Write-Host '[setup-vendor] done: vs/base + platform/instantiation + platform/registry @ 1.109.5'
