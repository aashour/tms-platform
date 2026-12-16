# Smoke test for the local TMS platform (PowerShell 5.1, ASCII only). DEV ONLY.
# Usage (from tms-platform/):  .\local\smoke.ps1 -UserToken <Entra access token for TMS_API_SCOPE>
# Browser sign-in is interactive (real Entra, MFA), so the script checks that the BFF redirects to Entra, then calls the
# APIs through the gateway the way the BFF does: Gravitee AM bearer (client credentials) + X-User-Token.
param(
    [Parameter(Mandatory = $true)][string]$UserToken,
    [string]$Gateway = 'http://127.0.0.1:8080',
    [string]$Web = 'http://127.0.0.1:3000',
    [int]$WaitSeconds = 600
)
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '.env'
$cfg = @{}
Get-Content $envFile | ForEach-Object { if ($_ -match '^([A-Z0-9_]+)=(.*)$') { $cfg[$Matches[1]] = $Matches[2] } }
$failed = 0
function Step([string]$name, [scriptblock]$body) {
    try { $r = & $body; Write-Host ("PASS  " + $name); return $r }
    catch { Write-Host ("FAIL  " + $name + " : " + $_.Exception.Message); $script:failed++; return $null }
}
function Call([string]$method, [string]$url, $body, [hashtable]$extra = @{}) {
    $h = @{ 'Authorization' = "Bearer $script:bearer"; 'X-User-Token' = $UserToken } + $extra
    $p = @{ Method = $method; Uri = $url; Headers = $h; UseBasicParsing = $true }
    if ($null -ne $body) { $p.Body = $body; if (-not $h.ContainsKey('Content-Type')) { $p.ContentType = 'application/json' } }
    Invoke-RestMethod @p
}

$apis = 'tms-task','tms-sla','tms-org','tms-collab','tms-workflow','tms-rules','tms-notify','tms-integration','tms-file','tms-reporting','tms-audit'
Step 'health: 11 services through the gateway' {
    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    foreach ($a in $apis) {
        while ($true) {
            try { Invoke-WebRequest -UseBasicParsing -Uri "$Gateway/$a/v1/healthz" | Out-Null; break }
            catch { if ((Get-Date) -gt $deadline) { throw "$a not healthy" }; Start-Sleep 5 }
        }
    }
} | Out-Null
Step 'health: web (BFF)' { Invoke-WebRequest -UseBasicParsing -Uri "$Web/healthz" | Out-Null } | Out-Null
Step 'sign-in: BFF hands out an Entra auth URL' {
    # POST /api/auth/login answers 200 { authUrl } (the browser navigates to it); it is not a redirect.
    $r = Invoke-RestMethod -Method Post -UseBasicParsing -Uri "$Web/api/auth/login"
    if ($r.authUrl -notlike 'https://login.microsoftonline.com/*') { throw "unexpected authUrl host" }
} | Out-Null
$script:bearer = Step 'gravitee AM token (client credentials)' {
    # client_secret_basic, as the BFF does: the endpoint answers invalid_client to a secret in the body.
    $pair = [uri]::EscapeDataString($cfg['WEB_GRAVITEE_CLIENT_ID']) + ':' + [uri]::EscapeDataString($cfg['WEB_GRAVITEE_CLIENT_SECRET'])
    $basic = @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pair)) }
    (Invoke-RestMethod -Method Post -Uri $cfg['AM_TOKEN_ENDPOINT'] -Headers $basic -Body @{ grant_type = 'client_credentials' }).access_token
}
if (-not $script:bearer) { Write-Host 'FAIL  cannot continue without a bearer'; exit 1 }

$title = 'smoke ' + (Get-Date -Format 'yyyyMMddHHmmss')
$task = Step 'task: create' {
    $b = @{ title = $title; priority = 'Normal'; category = 'general' } | ConvertTo-Json
    Call 'Post' "$Gateway/tms-task/v1/tasks" $b @{ 'Idempotency-Key' = [guid]::NewGuid().ToString() }
}
Step 'task: read back' {
    $t = Call 'Get' ("$Gateway/tms-task/v1/tasks/" + $task.id) $null
    if ($t.title -ne $title) { throw 'title differs' }
} | Out-Null
Step 'notification: one appears within 60 s' {
    $deadline = (Get-Date).AddSeconds(60)
    do {
        $n = Call 'Get' "$Gateway/tms-notify/v1/notifications" $null
        if (@($n.items).Count -gt 0) { return }
        Start-Sleep 5
    } while ((Get-Date) -lt $deadline)
    throw 'no notification'
} | Out-Null
Step 'file: upload and ClamAV scan is Clean' {
    $content = 'smoke test file'
    $init = @{ fileName = 'smoke.txt'; sizeBytes = $content.Length; purpose = 'attachment'; contentType = 'text/plain'; taskId = $task.id } | ConvertTo-Json
    $f = Call 'Post' "$Gateway/tms-file/v1/files" $init
    Call 'Put' "$Gateway/tms-file/v1/files/$($f.id)/content" $content @{ 'Content-Type' = 'application/octet-stream' } | Out-Null
    Call 'Post' "$Gateway/tms-file/v1/files/$($f.id)/complete" $null | Out-Null
    $deadline = (Get-Date).AddSeconds(90)
    do {
        $m = Call 'Get' "$Gateway/tms-file/v1/files/$($f.id)/metadata" $null
        if ($m.scanState -eq 'Clean') { return }
        if ($m.scanState -in 'Infected', 'Failed') { throw "scanState $($m.scanState)" }
        Start-Sleep 5
    } while ((Get-Date) -lt $deadline)
    throw 'scan still Pending'
} | Out-Null
Step 'audit: POST /audit/verify' {
    $v = Call 'Post' "$Gateway/tms-audit/v1/audit/verify" $null
    if ($v.PSObject.Properties.Name -contains 'valid' -and -not $v.valid) { throw 'chain invalid' }
} | Out-Null

if ($failed -gt 0) { Write-Host "$failed step(s) failed"; exit 1 }
Write-Host 'All steps passed'
exit 0
