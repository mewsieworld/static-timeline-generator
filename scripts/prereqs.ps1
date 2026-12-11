# Checks, downloads and installs what the editor and the build need. Used by "0.Prequisites.bat".
#
#   -Mode Check    1. Shows what is already installed (Node.js, npm, this project's packages,
#                     your starting files, Git, Python) and looks up the latest versions online.
#                  2. Downloads everything that is new or missing into a temporary folder, and
#                     checks each installer against its official SHA-256 checksum.
#                  Nothing is installed or changed. Exit code: 0 = updates are ready, 10 = everything
#                  is up to date, 1 = error. Their names are in two lists:
#                    <Stage>\updates.txt   needed (missing or too old), and Git
#                    <Stage>\optional.txt  newer Node.js / Python than this project needs
#   -Mode Install  Installs what Check downloaded, for the lists you said yes to:
#                  -Groups Main, Optional or Main,Optional.
#   -Mode Discard  Deletes the downloads (after "0 = No").
#
# Set the environment variable TIMELINE_PREREQS_DRYRUN=1 to pretend everything needs updating:
# Check then downloads everything (so downloads and checksums can be tested), and Install only
# says what it would do. Nothing is installed in a dry run.
param(
  [Parameter(Mandatory = $true)][ValidateSet('Check', 'Install', 'Discard')][string]$Mode,
  [Parameter(Mandatory = $true)][string]$Stage,
  [string]$Groups = 'Main,Optional'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # much faster downloads in Windows PowerShell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = Split-Path -Parent $PSScriptRoot
$StateFile = Join-Path $Stage 'state.json'
$UpdatesFile = Join-Path $Stage 'updates.txt'
$OptionalFile = Join-Path $Stage 'optional.txt'
$MinNode = [version]'20.19.0'
$DryRun = $env:TIMELINE_PREREQS_DRYRUN -eq '1'

function Row([string]$label, [string]$value) {
  Write-Host ('      ' + ($label + ' ').PadRight(22, '.') + ' ' + $value)
}

function Get-Ver($text) {
  if ("$text" -match '(\d+)\.(\d+)\.(\d+)') {
    return [version]"$($matches[1]).$($matches[2]).$($matches[3])"
  }
  return $null
}

function Find-Node {
  $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $p = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if (Test-Path $p) { return $p }
  return $null
}

function Find-Git {
  $cmd = Get-Command git.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $p = Join-Path $env:ProgramFiles 'Git\cmd\git.exe'
  if (Test-Path $p) { return $p }
  return $null
}

# Every real Python on this PC: the ones registered by the python.org installers, plus any
# python.exe on the PATH. Windows' "python.exe" shortcut that only opens the Microsoft Store
# prints no version, so it is skipped. Returns the newest: @{ Path; Version; AllUsers }.
function Find-Python {
  $paths = New-Object System.Collections.Generic.List[string]
  foreach ($key in 'HKCU:\Software\Python\PythonCore', 'HKLM:\Software\Python\PythonCore', 'HKLM:\Software\WOW6432Node\Python\PythonCore') {
    if (-not (Test-Path $key)) { continue }
    foreach ($sub in Get-ChildItem $key -ErrorAction SilentlyContinue) {
      $dir = (Get-ItemProperty (Join-Path $sub.PSPath 'InstallPath') -ErrorAction SilentlyContinue).'(default)'
      if ($dir) { $paths.Add((Join-Path $dir 'python.exe')) }
    }
  }
  foreach ($cmd in @(Get-Command python.exe, python3.exe -All -ErrorAction SilentlyContinue)) { $paths.Add($cmd.Source) }
  $best = $null
  foreach ($p in ($paths | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $p)) { continue }
    $out = try { (& $p --version 2>&1) -join ' ' } catch { '' }
    $ver = Get-Ver $out
    if ($ver -and (-not $best -or $ver -gt $best.Version)) {
      $best = @{ Path = $p; Version = $ver; AllUsers = $p -notlike "$env:LOCALAPPDATA*" -and $p -notlike '*\WindowsApps\*' }
    }
  }
  return $best
}

function Get-Arch {
  switch ($env:PROCESSOR_ARCHITECTURE) {
    'ARM64' { return 'arm64' }
    'x86' { if ($env:PROCESSOR_ARCHITEW6432 -eq 'AMD64') { return 'x64' } else { return 'x86' } }
    default { return 'x64' }
  }
}

function Test-Hash([string]$file, [string]$expected) {
  return (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash.ToLower() -eq $expected.ToLower()
}

# Downloads $url to $file unless an identical (checksum-verified) copy is already there.
function Save-Verified([string]$url, [string]$file, [string]$sha256, [string]$what) {
  if ((Test-Path -LiteralPath $file) -and (Test-Hash $file $sha256)) {
    Row $what 'already downloaded, checksum OK'
    return
  }
  Row $what 'downloading...'
  Invoke-WebRequest -Uri $url -OutFile $file -UseBasicParsing
  if (-not (Test-Hash $file $sha256)) {
    Remove-Item -LiteralPath $file -Force
    throw "$what did not match its official checksum, so it was deleted. Try again later."
  }
  Row $what 'downloaded, checksum OK'
}

function Save-State($state) {
  $state | ConvertTo-Json | Set-Content -LiteralPath $StateFile -Encoding UTF8
}

# ======================================================================================= CHECK
function Invoke-Check {
  New-Item -ItemType Directory -Force -Path $Stage | Out-Null
  Remove-Item -LiteralPath $UpdatesFile, $OptionalFile -Force -ErrorAction SilentlyContinue
  $state = [ordered]@{
    nodeVersion = $null; nodeInstaller = $null; nodeOptional = $false
    packages = $false; packagesReady = $false
    files = @()
    gitVersion = $null; gitInstaller = $null
    pythonVersion = $null; pythonInstaller = $null; pythonAllUsers = $false; pythonOptional = $false
  }
  $names = New-Object System.Collections.Generic.List[string]    # needed
  $optional = New-Object System.Collections.Generic.List[string] # newer than needed
  if ($DryRun) { Write-Host '      (dry run: pretending everything needs updating; nothing will be installed)' }

  Write-Host '[1/3] Checking what is already installed...'

  # --- Node.js (includes npm)
  $node = Find-Node
  $nodeVer = if ($node) { Get-Ver (& $node --version) } else { $null }
  $lts = $null
  try {
    # Saved first: Windows PowerShell passes a downloaded list down a pipe as ONE item otherwise.
    $releases = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json'
    $lts = @($releases) | Where-Object { $_.lts } | Select-Object -First 1
  } catch {
    Row 'Latest Node.js' 'could not reach nodejs.org (offline?)'
  }
  $ltsVer = if ($lts) { Get-Ver $lts.version } else { $null }
  $needNode = $false
  if (-not $nodeVer) {
    Row 'Node.js' 'not installed (required)'; $needNode = $true
  } elseif ($nodeVer -lt $MinNode) {
    Row 'Node.js' "v$nodeVer is too old (20.19 or newer is required)"; $needNode = $true
  } elseif ($ltsVer -and $nodeVer -lt $ltsVer) {
    Row 'Node.js' "v$nodeVer (newer version available: v$ltsVer)"; $needNode = $true
  } else {
    Row 'Node.js' "v$nodeVer, up to date"
  }
  if ($DryRun -and $ltsVer) { $needNode = $true }

  $npm = if ($node) { Join-Path (Split-Path $node) 'npm.cmd' } else { $null }
  if ($npm -and (Test-Path $npm)) {
    Row 'npm' ("$(& $npm --version) (comes with Node.js)")
  } else {
    Row 'npm' 'not installed (comes with Node.js)'
  }

  # --- This project's packages (node_modules)
  $needPackages = $false
  if (-not (Test-Path (Join-Path $Root 'node_modules'))) {
    Row 'Project packages' 'not installed (required)'; $needPackages = $true
  } elseif ($npm -and (Test-Path $npm)) {
    Push-Location $Root
    & $npm ls --depth=0 *> $null
    $lsCode = $LASTEXITCODE
    Pop-Location
    if ($lsCode -ne 0) { Row 'Project packages' 'incomplete (will be repaired)'; $needPackages = $true }
    else { Row 'Project packages' 'installed' }
  } else {
    Row 'Project packages' 'installed (checked again after Node.js)'
  }
  if ($DryRun) { $needPackages = $true }

  # --- Starting files and folders
  $missing = @()
  if ($node) {
    $missing = @(& $node (Join-Path $Root 'scripts\setup.js') --check | Where-Object { $_ })
    if ($missing.Count) { Row 'Starting files' ("missing: " + ($missing -join ', ')) }
    else { Row 'Starting files' 'in place' }
  } else {
    # Needs Node.js to check; they're created right after Node.js is installed.
    $missing = @('(checked after Node.js is installed)')
    Row 'Starting files' 'checked after Node.js is installed'
  }
  $state.files = $missing

  # --- Git (optional: only needed to publish with GitHub Pages)
  $git = Find-Git
  $gitVer = if ($git) { Get-Ver (& $git --version) } else { $null }
  $release = $null
  try {
    $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest' `
      -Headers @{ 'User-Agent' = 'timeline-prerequisites' }
  } catch {
    Row 'Latest Git' 'could not reach github.com (offline?)'
  }
  $gitLatest = if ($release) { Get-Ver $release.tag_name } else { $null }
  $needGit = $false
  if (-not $gitVer) {
    Row 'Git' 'not installed (optional, only for GitHub Pages)'; $needGit = [bool]$gitLatest
  } elseif ($gitLatest -and $gitVer -lt $gitLatest) {
    Row 'Git' "$gitVer (newer version available: $gitLatest)"; $needGit = $true
  } else {
    Row 'Git' "$gitVer, up to date"
  }
  if ($DryRun -and $gitLatest) { $needGit = $true }

  # --- Python (optional: not needed by the editor or the build)
  $py = Find-Python
  $pyRelease = $null
  try {
    $pyReleases = Invoke-RestMethod -Uri 'https://www.python.org/api/v2/downloads/release/?is_published=true&pre_release=false'
    $pyRelease = @($pyReleases) | Where-Object { $_.is_latest -and $_.name -like 'Python 3*' } | Select-Object -First 1
  } catch {
    Row 'Latest Python' 'could not reach python.org (offline?)'
  }
  $pyLatest = if ($pyRelease) { Get-Ver $pyRelease.name } else { $null }
  $needPython = $false
  if (-not $py) {
    Row 'Python' 'not installed (optional)'; $needPython = [bool]$pyLatest
  } elseif ($pyLatest -and $py.Version -lt $pyLatest) {
    Row 'Python' "$($py.Version) (newer version available: $pyLatest)"; $needPython = $true
  } else {
    Row 'Python' "$($py.Version), up to date"
  }
  if ($DryRun -and $pyLatest) { $needPython = $true }

  # ===================================================================================== DOWNLOAD
  Write-Host ''
  Write-Host '[2/3] Downloading updates (nothing is installed yet)...'
  $anything = $needNode -or $needPackages -or $needGit -or $needPython -or $missing.Count
  if (-not $anything) {
    Write-Host '      Nothing to download: everything is up to date.'
    Save-State $state
    exit 10
  }

  if ($needNode) {
    if (-not $lts) { throw 'Node.js needs installing, but nodejs.org could not be reached. Check your internet connection.' }
    $arch = Get-Arch
    $name = "node-$($lts.version)-$arch.msi"
    $base = "https://nodejs.org/dist/$($lts.version)"
    $sums = (Invoke-WebRequest -Uri "$base/SHASUMS256.txt" -UseBasicParsing).Content
    $line = ($sums -split "`n") | Where-Object { $_ -match ([regex]::Escape($name) + '\s*$') } | Select-Object -First 1
    if (-not $line) { throw "nodejs.org publishes no checksum for $name." }
    $file = Join-Path $Stage $name
    Save-Verified "$base/$name" $file (($line -split '\s+')[0]) "Node.js $($lts.version)"
    $state.nodeVersion = $lts.version
    $state.nodeInstaller = $file
    # Already new enough for this project: the update is only offered, in its own question.
    $state.nodeOptional = [bool]($nodeVer -and $nodeVer -ge $MinNode)
    if ($state.nodeOptional) { $optional.Add("Node.js $($lts.version)") } else { $names.Add("Node.js $($lts.version)") }
  }

  if ($needPackages) {
    if ($npm -and (Test-Path $npm)) {
      # Install into a scratch copy of the project, which fills npm's download cache. The real
      # install then copies from that cache, without downloading anything.
      $scratch = Join-Path $Stage 'packages'
      Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
      New-Item -ItemType Directory -Force -Path $scratch | Out-Null
      Copy-Item (Join-Path $Root 'package.json'), (Join-Path $Root 'package-lock.json') $scratch
      Row 'Project packages' 'downloading...'
      Push-Location $scratch
      & $npm ci --ignore-scripts --no-audit --no-fund --loglevel=error *> $null
      $code = $LASTEXITCODE
      Pop-Location
      Remove-Item -LiteralPath $scratch -Recurse -Force -ErrorAction SilentlyContinue
      if ($code -ne 0) { throw 'Downloading the project packages failed. Check your internet connection.' }
      Row 'Project packages' 'downloaded'
      $state.packagesReady = $true
    } else {
      Row 'Project packages' 'will download right after Node.js is installed'
    }
    $state.packages = $true
    $names.Add('project packages')
  }

  if ($missing.Count) {
    Row 'Starting files' 'nothing to download (made from templates/)'
    $names.Add('starting files')
  }

  if ($needGit) {
    $arch = Get-Arch
    $pattern = switch ($arch) { 'arm64' { '^Git-[\d.]+-arm64\.exe$' } 'x86' { '^Git-[\d.]+-32-bit\.exe$' } default { '^Git-[\d.]+-64-bit\.exe$' } }
    $asset = $release.assets | Where-Object { $_.name -match $pattern } | Select-Object -First 1
    $sha = $null
    if ($asset -and $asset.digest -match '^sha256:([0-9a-f]{64})$') { $sha = $matches[1] }
    elseif ($asset) {
      $hit = ($release.body -split "`n") | Where-Object { $_ -match [regex]::Escape($asset.name) -and $_ -match '([0-9a-f]{64})' } | Select-Object -First 1
      if ($hit -and $hit -match '([0-9a-f]{64})') { $sha = $matches[1] }
    }
    if (-not $asset -or -not $sha) {
      Row 'Git' 'no verified installer found; get it from https://git-scm.com instead'
    } else {
      $file = Join-Path $Stage $asset.name
      Save-Verified $asset.browser_download_url $file $sha "Git $gitLatest"
      $state.gitVersion = "$gitLatest"
      $state.gitInstaller = $file
      $names.Add($(if ($gitVer) { "Git $gitLatest" } else { "Git $gitLatest (optional)" }))
    }
  }

  if ($needPython) {
    $id = ($pyRelease.resource_uri -split '/' | Where-Object { $_ })[-1]
    $files = Invoke-RestMethod -Uri "https://www.python.org/api/v2/downloads/release_file/?release=$id"
    $suffix = switch (Get-Arch) { 'arm64' { '-arm64\.exe$' } 'x86' { '/python-[\d.]+\.exe$' } default { '-amd64\.exe$' } }
    $pick = @($files) | Where-Object { $_.url -match $suffix -and $_.name -like 'Windows installer*' } | Select-Object -First 1
    if (-not $pick -or $pick.sha256_sum -notmatch '^[0-9a-f]{64}$') {
      Row 'Python' 'no verified installer found; get it from https://www.python.org instead'
    } else {
      $file = Join-Path $Stage ($pick.url -split '/')[-1]
      Save-Verified $pick.url $file $pick.sha256_sum "Python $pyLatest"
      $state.pythonVersion = "$pyLatest"
      $state.pythonInstaller = $file
      # Update a copy installed for all users in place; otherwise install just for you (no permission needed).
      $state.pythonAllUsers = [bool]($py -and $py.AllUsers -and $py.Version.Major -eq $pyLatest.Major -and $py.Version.Minor -eq $pyLatest.Minor)
      # An update of a Python you already have goes in the "newer than needed" question.
      $state.pythonOptional = [bool]$py
      if ($py) { $optional.Add("Python $pyLatest") } else { $names.Add("Python $pyLatest (optional)") }
    }
  }

  Save-State $state
  if ($names.Count -eq 0 -and $optional.Count -eq 0) {
    Write-Host '      Nothing to install.'
    exit 10
  }
  if ($names.Count) { [IO.File]::WriteAllText($UpdatesFile, ($names -join ', '), [Text.Encoding]::ASCII) }
  if ($optional.Count) { [IO.File]::WriteAllText($OptionalFile, ($optional -join ' and '), [Text.Encoding]::ASCII) }
  exit 0
}

# ===================================================================================== INSTALL
function Invoke-Install {
  if (-not (Test-Path -LiteralPath $StateFile)) { throw 'Nothing has been downloaded yet. Run 0.Prequisites.bat again.' }
  $state = Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json
  $chosen = @($Groups -split ',' | ForEach-Object { $_.Trim() })
  $main = $chosen -contains 'Main'
  $extra = $chosen -contains 'Optional'
  # Leave out whatever you said no to.
  if ($state.nodeInstaller -and -not $(if ($state.nodeOptional) { $extra } else { $main })) { $state.nodeInstaller = $null }
  if ($state.pythonInstaller -and -not $(if ($state.pythonOptional) { $extra } else { $main })) { $state.pythonInstaller = $null }
  if (-not $main) { $state.packages = $false; $state.files = @(); $state.gitInstaller = $null }
  Write-Host '[3/3] Installing...'
  $installed = 'installed'
  if ($DryRun) {
    Write-Host '      (dry run: only saying what would happen)'
    $installed = 'would be installed (dry run)'
  }

  if ($state.nodeInstaller) {
    Row "Node.js $($state.nodeVersion)" 'installing (Windows will ask for permission)...'
    if (-not $DryRun) {
      $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList "/i `"$($state.nodeInstaller)`" /passive /norestart" -Wait -PassThru -Verb RunAs
      if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { throw "The Node.js installer stopped with code $($p.ExitCode)." }
    }
    Row "Node.js $($state.nodeVersion)" $installed
  }

  # Use the freshly installed Node.js even though this window's PATH doesn't know it yet.
  $node = Find-Node
  $programNode = Join-Path $env:ProgramFiles 'nodejs\node.exe'
  if ($state.nodeInstaller -and (Test-Path $programNode)) { $node = $programNode }
  if (-not $node) { throw 'Node.js could not be found after installing. Restart your computer and run this again.' }
  $npm = Join-Path (Split-Path $node) 'npm.cmd'
  $env:Path = (Split-Path $node) + ';' + $env:Path

  if ($state.packages) {
    Row 'Project packages' 'installing...'
    if (-not $DryRun) {
      Push-Location $Root
      $offline = if ($state.packagesReady) { '--prefer-offline' } else { '--prefer-online' }
      & $npm ci $offline --no-audit --no-fund --loglevel=error
      if ($LASTEXITCODE -ne 0) { & $npm install --no-audit --no-fund --loglevel=error }
      $code = $LASTEXITCODE
      Pop-Location
      if ($code -ne 0) { throw 'Installing the project packages failed. See the messages above.' }
    }
    Row 'Project packages' $installed
  }

  if (@($state.files).Count) {
    Row 'Starting files' 'creating...'
    if (-not $DryRun) {
      & $node (Join-Path $Root 'scripts\setup.js')
      if ($LASTEXITCODE -ne 0) { throw 'Creating the starting files failed.' }
    }
    Row 'Starting files' $(if ($DryRun) { 'would be created (dry run)' } else { 'created (existing files are never changed)' })
  }

  if ($state.gitInstaller) {
    Row "Git $($state.gitVersion)" 'installing (Windows will ask for permission)...'
    if (-not $DryRun) {
      $p = Start-Process -FilePath $state.gitInstaller -ArgumentList '/VERYSILENT /NORESTART /SP- /SUPPRESSMSGBOXES' -Wait -PassThru -Verb RunAs
      if ($p.ExitCode -ne 0) { throw "The Git installer stopped with code $($p.ExitCode)." }
    }
    Row "Git $($state.gitVersion)" $installed
  }

  if ($state.pythonInstaller) {
    $all = [bool]$state.pythonAllUsers
    Row "Python $($state.pythonVersion)" $(if ($all) { 'installing (Windows will ask for permission)...' } else { 'installing...' })
    if (-not $DryRun) {
      $pyArgs = "/quiet InstallAllUsers=$([int]$all) InstallLauncherAllUsers=$([int]$all) PrependPath=1 Include_launcher=1 Include_test=0"
      $p = if ($all) { Start-Process -FilePath $state.pythonInstaller -ArgumentList $pyArgs -Wait -PassThru -Verb RunAs }
      else { Start-Process -FilePath $state.pythonInstaller -ArgumentList $pyArgs -Wait -PassThru }
      if ($p.ExitCode -ne 0 -and $p.ExitCode -ne 3010) { throw "The Python installer stopped with code $($p.ExitCode)." }
    }
    Row "Python $($state.pythonVersion)" $installed
  }

  Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue
}

try {
  switch ($Mode) {
    'Check' { Invoke-Check }
    'Install' { Invoke-Install; exit 0 }
    'Discard' { Remove-Item -LiteralPath $Stage -Recurse -Force -ErrorAction SilentlyContinue; exit 0 }
  }
} catch {
  Write-Host ''
  Write-Host ('      Problem: ' + $_.Exception.Message)
  exit 1
}
