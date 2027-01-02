[CmdletBinding()]
param([switch]$Fresh, [switch]$NativeAuthHttps)

$ErrorActionPreference = 'Stop'
$qaRoot = Join-Path $env:LOCALAPPDATA 'MadrastyBuild/qa-supabase'
$qaSupabase = Join-Path $qaRoot 'supabase'
$qaContainer = 'supabase_db_madrasty_final_qa'
$repo = Split-Path -Parent $PSScriptRoot
if ($NativeAuthHttps) {
  if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Linux' -or $env:LOCALAPPDATA -ne $env:RUNNER_TEMP -or (Test-Path -LiteralPath (Join-Path $PSScriptRoot '.env.local')) -or (Test-Path -LiteralPath $qaRoot)) {
    throw 'Native Auth HTTPS fixture requires a fresh disposable hosted Linux runner.'
  }
}
New-Item -ItemType Directory -Path $qaSupabase -Force | Out-Null
foreach ($folder in @('migrations','templates')) {
  $destination = Join-Path $qaSupabase $folder
  New-Item -ItemType Directory -Path $destination -Force | Out-Null
  Get-ChildItem -File -LiteralPath (Join-Path $repo "supabase/$folder") |
    ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $destination }
}
$config = @'
project_id = "madrasty_final_qa"
[api]
port = 55421
[db]
port = 55422
shadow_port = 55420
major_version = 17
[db.seed]
enabled = false
[studio]
enabled = false
[inbucket]
enabled = true
port = 55424
[analytics]
enabled = false
[auth]
site_url = "http://127.0.0.1:4300"
additional_redirect_urls = ["http://127.0.0.1:4300/**"]
enable_signup = false
minimum_password_length = 8
password_requirements = "lower_upper_letters_digits_symbols"
[auth.hook.custom_access_token]
enabled = true
uri = "pg-functions://postgres/app/block_revoked_auth_refresh"
[auth.mfa.totp]
enroll_enabled = false
verify_enabled = false
[auth.email]
double_confirm_changes = true
enable_confirmations = true
secure_password_change = true

# Authenticated changes use current-password proof; no change notification mail.
[auth.email.notification.password_changed]
enabled = false
[auth.email.template.email_change]
subject = "Madrasty El Arabia — تأكيد تغيير البريد / E-Mail-Adresse ändern"
content_path = "./supabase/templates/email-change.html"
[auth.email.template.recovery]
subject = "Madrasty El Arabia — استرجاع كلمة المرور / Passwort zurücksetzen"
content_path = "./supabase/templates/recovery.html"
[storage]
enabled = true
'@
if ($NativeAuthHttps) {
  # The pinned CLI derives the actual GoTrue issuer from auth.external_url.
  # The native harness exposes this exact endpoint via a verified loopback TLS proxy.
  $config = $config.Replace('[auth]', "[auth]`nexternal_url = `"https://127.0.0.1:55425/auth/v1`"")
}
$config | Set-Content -LiteralPath (Join-Path $qaSupabase 'config.toml') -Encoding utf8NoBOM

$hostedQa = $env:GITHUB_ACTIONS -eq 'true' -and $env:RUNNER_ENVIRONMENT -eq 'github-hosted' -and $env:RUNNER_OS -eq 'Linux' -and $env:LOCALAPPDATA -eq $env:RUNNER_TEMP
if ($hostedQa) {
  & node (Join-Path $PSScriptRoot 'readiness/runner-ports.mjs') diagnose
  if ($LASTEXITCODE -ne 0) { throw 'Hosted fixture port diagnostic failed before startup.' }
}
$startLog = Join-Path $qaRoot 'start.log'
supabase start --workdir $qaRoot --exclude 'studio,realtime,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta' *> $startLog
if ($LASTEXITCODE -ne 0) {
  # Log only fixed categories, not CLI output: the raw log may contain credentials.
  $categories = @{
    'container image download or registry' = 'pull access denied|failed to pull|toomanyrequests|rate limit|TLS handshake timeout|manifest unknown'
    'network or service health' = 'connection refused|context deadline exceeded|i/o timeout|health check|unhealthy|network is unreachable'
    'disk capacity exhausted' = 'no space left'
    'port conflict' = 'address already in use|port is already allocated'
    'memory exhausted' = 'out of memory'
    'migration or database failure' = 'SQLSTATE|migration.*failed|syntax error|permission denied'
  }
  $raw = Get-Content -LiteralPath $startLog -Raw -ErrorAction SilentlyContinue
  $found = @($categories.Keys | Where-Object { $raw -match $categories[$_] })
  if ($found.Count -gt 0) { Write-Warning ("Local QA startup category: " + ($found -join "; ")) }
  else { Write-Warning 'Local QA startup category: unclassified CLI failure' }
  if ($hostedQa -and $found -contains 'port conflict') {
    & node (Join-Path $PSScriptRoot 'readiness/runner-ports.mjs') diagnose $startLog
  }
  if ($hostedQa -and $found -contains 'migration or database failure') {
    # Never print the raw CLI output, SQL statement, details or credential-bearing
    # context. Only extract migration filename and PostgreSQL SQLSTATE identifiers.
    $lastMigration = @([regex]::Matches($raw, 'Applying migration ([0-9]{14}_[a-zA-Z0-9_-]+\.sql)') | ForEach-Object { $_.Groups[1].Value }) | Select-Object -Last 1
    $states = @([regex]::Matches($raw, 'SQLSTATE[ :]+([0-9A-Z]{5})') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    if ($lastMigration) { Write-Warning ("Last migration: " + $lastMigration) }
    if ($states.Count -gt 0) { Write-Warning ("Migration SQLSTATE: " + ($states -join ',')) }
    # Safe numeric location and SQL grammar keyword diagnostics; never print arbitrary identifiers or raw SQL.
    $statement = [regex]::Match($raw, 'At statement:\s*(\d+)')
    if ($statement.Success) { Write-Warning ("Migration statement number: " + $statement.Groups[1].Value) }
    $syntax = [regex]::Match($raw, 'syntax error at or near "(day|as|where|when|then|else|end|return|select|from|join|on|group|order|limit|union|case|\)|\(|;|,)"', 'IgnoreCase')
    if ($syntax.Success) { Write-Warning ("Migration grammar token: " + $syntax.Groups[1].Value) }
  }
  throw "Local QA startup failed. Inspect $startLog privately."
}

if ($Fresh) {
  $containerPath = docker inspect --format '{{ index .Config.Labels "com.supabase.cli.workdir" }}' $qaContainer
  $containerProject = docker inspect --format '{{ index .Config.Labels "com.supabase.cli.project" }}' $qaContainer
  if ($LASTEXITCODE -ne 0 -or $containerPath -ne $qaRoot -or $containerProject -ne 'madrasty_final_qa') {
    throw 'Refusing to reset a stack that does not match the dedicated local QA identity.'
  }
  $resetLog = Join-Path $qaRoot 'reset.log'
  supabase db reset --local --workdir $qaRoot *> $resetLog
  if ($LASTEXITCODE -ne 0) { throw "Local fixture reset failed. Inspect $resetLog privately." }
  $bindingsPath = Join-Path $PSScriptRoot '.env.local'
  if (Test-Path -LiteralPath $bindingsPath) { Remove-Item -LiteralPath $bindingsPath }
}
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot '.env.local'))) {
  & (Join-Path $PSScriptRoot 'local.ps1')
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
Write-Output 'The isolated QA stack is ready.'
