param(
    [string]$BackupFile
)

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

if (-not $BackupFile) {
    $latestBackup = Get-ChildItem -LiteralPath $backupDirectory -Filter "$($databaseSettings['DB_NAME'])-*.dump" -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $latestBackup) {
        throw "No backup dump was found in '$backupDirectory'."
    }
    $BackupFile = $latestBackup.FullName
}

if (-not (Test-Path -LiteralPath $BackupFile -PathType Leaf)) {
    throw "Backup file not found: '$BackupFile'."
}
$BackupFile = (Resolve-Path -LiteralPath $BackupFile).Path

$postgresBin = "C:\Program Files\PostgreSQL\19\bin"
$psqlPath = Join-Path $postgresBin "psql.exe"
$pgRestorePath = Join-Path $postgresBin "pg_restore.exe"
if (-not (Test-Path -LiteralPath $psqlPath -PathType Leaf) -or
    -not (Test-Path -LiteralPath $pgRestorePath -PathType Leaf)) {
    throw "psql.exe and pg_restore.exe must be present in '$postgresBin'."
}

$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$testDatabase = "banking_app_restore_test_$timestamp"
$previousPgPassword = $env:PGPASSWORD
$created = $false
try {
    $env:PGPASSWORD = $databaseSettings['DB_PASSWORD']

    & $psqlPath `
        --host=$($databaseSettings['DB_HOST']) `
        --port=$($databaseSettings['DB_PORT']) `
        --username=$($databaseSettings['DB_USER']) `
        --dbname=$($databaseSettings['DB_NAME']) `
        --no-psqlrc `
        --set=ON_ERROR_STOP=1 `
        --command="CREATE DATABASE $testDatabase"
    if ($LASTEXITCODE -ne 0) {
        throw "Could not create the temporary restore database (psql exit code $LASTEXITCODE)."
    }
    $created = $true

    & $pgRestorePath `
        --host=$($databaseSettings['DB_HOST']) `
        --port=$($databaseSettings['DB_PORT']) `
        --username=$($databaseSettings['DB_USER']) `
        --dbname=$testDatabase `
        --no-owner `
        --exit-on-error `
        $BackupFile
    if ($LASTEXITCODE -ne 0) {
        throw "pg_restore failed with exit code $LASTEXITCODE. The temporary database '$testDatabase' was created and may contain a partial restore."
    }
}
finally {
    $env:PGPASSWORD = $previousPgPassword
}

Write-Host "Backup restored successfully."
Write-Host "Backup: $BackupFile"
Write-Host "Temporary database: $testDatabase"
