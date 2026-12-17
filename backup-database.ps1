$ErrorActionPreference = "Stop"

$projectDirectory = $PSScriptRoot
$envFile = Join-Path $projectDirectory ".env"
$backupDirectory = "C:\Users\argon_rib86ao\OneDrive\Banking-App-DB-Backup"

if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    throw "Could not find the project's .env file at '$envFile'."
}

$databaseSettings = @{}
foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^\s*(DB_HOST|DB_PORT|DB_NAME|DB_USER|DB_PASSWORD)\s*=\s*(.*)\s*$') {
        $value = $Matches[2].Trim()
        if (($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        $databaseSettings[$Matches[1]] = $value
    }
}

$requiredSettings = @('DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD')
$missingSettings = @($requiredSettings | Where-Object {
    -not $databaseSettings.ContainsKey($_) -or [string]::IsNullOrWhiteSpace($databaseSettings[$_])
})
if ($missingSettings.Count -gt 0) {
    throw "Missing database settings in .env: $($missingSettings -join ', ')"
}

$pgDump = Get-Command "pg_dump" -ErrorAction SilentlyContinue
if ($pgDump) {
    $pgDumpPath = $pgDump.Source
} else {
    $pgDumpPath = "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe"
    if (-not (Test-Path -LiteralPath $pgDumpPath -PathType Leaf)) {
        throw "pg_dump was not found on PATH or at '$pgDumpPath'. Install PostgreSQL command-line tools or update the pg_dump path in this script."
    }
}

New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupFile = Join-Path $backupDirectory "$($databaseSettings['DB_NAME'])-$timestamp.dump"

$previousPgPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = $databaseSettings['DB_PASSWORD']
    & $pgDumpPath `
        --host=$($databaseSettings['DB_HOST']) `
        --port=$($databaseSettings['DB_PORT']) `
        --username=$($databaseSettings['DB_USER']) `
        --dbname=$($databaseSettings['DB_NAME']) `
        --format=custom `
        --file=$backupFile

    if ($LASTEXITCODE -ne 0) {
        throw "pg_dump failed with exit code $LASTEXITCODE."
    }
}
finally {
    $env:PGPASSWORD = $previousPgPassword
}

Write-Host "Database backup created: $backupFile"
