# =====================================================================
# getpaird_to_txt.ps1
# Continuously polls the getpaird overlay API and writes each value to
# its own .txt file (in "output") for OBS. A file is only rewritten when
# its value changes.
#
# Configuration: getpaird_to_txt.ini next to the script (created with
# default values if it does not exist).
# Settings: Url, Slot, IntervalSec, OutputDir, SaveRawJson, CleanStale,
# JsonFile, Cookie. A command-line option always overrides the .ini.
#
# Usage:
#   .\getpaird_to_txt.ps1                  (everything comes from the .ini)
#   .\getpaird_to_txt.ps1 -Slot 1          (overrides Slot from the .ini)
#   .\getpaird_to_txt.ps1 -ConfigFile finals.ini   (another config file)
#   .\getpaird_to_txt.ps1 -Once            (single request, for testing)
#   .\getpaird_to_txt.ps1 -JsonFile replay.json -Once   (replay a saved JSON)
#
# Output files:
#   tournament_name / _game / _format / _status / _twitch_channel
#   round_number, round_label, round_status, round_timer (mm:ss)
#   player1_name, player2_name, player1_life, player2_life  (match in the chosen Slot)
#   slot1_* .. slot3_*         (featured matches)
#     fields: p1, p2, p1_username, p2_username, p1_score, p2_score,
#             score ("2 - 1"), draws, status, bye, p1_record, p2_record,
#             p1_archetype, p2_archetype, p1_life, p2_life, table
#   pairings.txt               (all tables, one line per table)
#   standings.txt              (full standings, one line per player)
#   + the rest of the JSON (mode, config, ...) as flat files
#   data.json                  (raw JSON, if SaveRawJson)
#
# NB: keep this file ASCII-only (Windows PowerShell 5.1 reads .ps1 files
#     without a BOM as ANSI, so accented characters would break).
# =====================================================================

# No defaults here: anything not given on the command line is read from
# the .ini (see "Configuration" below).
param(
    [string] $ConfigFile = (Join-Path $PSScriptRoot "getpaird_to_txt.ini"),
    [string] $Url,                                            # overlay "data" URL
    [Alias("MainSlot")]
    [int]    $Slot,                                           # match (1, 2 or 3) used for player1_* / player2_*
    [double] $IntervalSec,                                    # delay between two requests (s)
    [string] $OutputDir,                                      # folder for the txt files
    [bool]   $SaveRawJson,                                    # also keep data.json
    [bool]   $CleanStale,                                     # delete .txt files no longer in the JSON
    [string] $JsonFile,                                       # read this JSON instead of the API (replay)
    [string] $Cookie,                                         # getpaird session cookie, if overlays require login
    [switch] $Once                                            # run one iteration then exit
)

$ErrorActionPreference = "Stop"
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

# --------------------------- Configuration ---------------------------

$DefaultIni = @'
; Configuration for getpaird_to_txt.ps1
; A command-line option (e.g. -Slot 1) overrides the value in this file.
; Lines starting with ; are comments.

[overlay]
; "data" URL of the tournament's getpaird overlay
Url = https://getpaird.io/overlay/<token>/data

; Featured match used for player1_* / player2_*: 1, 2 or 3
Slot = 2

; Delay between two requests, in seconds. getpaird limits requests:
; below 1 s it may answer "429 Too Many Requests".
IntervalSec = 1

; Folder for the .txt files (relative to this .ini's folder, or absolute)
OutputDir = output

; Also keep the raw JSON in data.json: true / false
SaveRawJson = true

; Delete .txt files that are no longer in the JSON (e.g. old tables): true / false
CleanStale = true

; Replay a saved JSON file instead of calling the API (empty = live)
JsonFile =

; getpaird session cookie, only needed if the overlay redirects to the login page.
; Paste the whole "Cookie" request header value from your browser (see README).
; Keep it private: anyone with this value can act as you on getpaird. Expires after a while.
Cookie =
'@

# Reads a simple "key = value" .ini (sections and ; # comments are ignored)
function Read-Ini([string] $Path) {
    $values = @{}   # case-insensitive
    foreach ($line in [System.IO.File]::ReadAllLines($Path, [System.Text.Encoding]::UTF8)) {
        $l = $line.Trim()
        if ($l -eq "" -or $l[0] -in @(';', '#', '[')) { continue }
        $eq = $l.IndexOf('=')
        if ($eq -lt 1) { continue }
        $values[$l.Substring(0, $eq).Trim()] = $l.Substring($eq + 1).Trim().Trim('"')
    }
    return $values
}

function ConvertTo-Bool([string] $Name, [string] $Value) {
    switch ($Value.ToLower()) {
        { $_ -in @("true", "1", "yes", "on", "oui") }  { return $true }
        { $_ -in @("false", "0", "no", "off", "non") } { return $false }
    }
    throw "Invalid value for $Name in the .ini: '$Value' (expected true or false)"
}

# Relative path -> absolute path, based on $Base
function Resolve-FullPath([string] $Path, [string] $Base) {
    if ([string]::IsNullOrWhiteSpace($Path)) { return "" }
    if ([System.IO.Path]::IsPathRooted($Path)) { return $Path }
    return [System.IO.Path]::GetFullPath((Join-Path $Base $Path))
}

$ConfigFile = Resolve-FullPath $ConfigFile (Get-Location).Path
if (-not (Test-Path -LiteralPath $ConfigFile)) {
    [System.IO.File]::WriteAllText($ConfigFile, ($DefaultIni -replace "`r?`n", "`r`n"), (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "Config file created: $ConfigFile" -ForegroundColor Yellow
}
$ini    = Read-Ini $ConfigFile
$iniDir = Split-Path -Parent $ConfigFile
$here   = (Get-Location).Path
$inv    = [Globalization.CultureInfo]::InvariantCulture

# Value from the .ini, or the default if missing / empty
function Get-Setting([string] $Name, $Default) {
    if ($ini.ContainsKey($Name) -and $ini[$Name] -ne "") { return $ini[$Name] }
    return $Default
}

function ConvertTo-Number([string] $Name, [string] $Value) {
    $n = 0.0
    if (-not [double]::TryParse($Value.Replace(',', '.'), [Globalization.NumberStyles]::Float, $inv, [ref]$n)) {
        throw "Invalid value for $Name in the .ini: '$Value' (expected a number)"
    }
    return $n
}

# Each setting: command line first, then .ini, then default
if (-not $PSBoundParameters.ContainsKey("Url"))         { $Url         = [string](Get-Setting "Url" "") }
if (-not $PSBoundParameters.ContainsKey("Slot"))        { $Slot        = [int](ConvertTo-Number "Slot" ([string](Get-Setting "Slot" 2))) }
if (-not $PSBoundParameters.ContainsKey("IntervalSec")) { $IntervalSec = ConvertTo-Number "IntervalSec" ([string](Get-Setting "IntervalSec" 1)) }
if (-not $PSBoundParameters.ContainsKey("SaveRawJson")) { $SaveRawJson = ConvertTo-Bool "SaveRawJson" ([string](Get-Setting "SaveRawJson" "true")) }
if (-not $PSBoundParameters.ContainsKey("CleanStale"))  { $CleanStale  = ConvertTo-Bool "CleanStale"  ([string](Get-Setting "CleanStale" "true")) }
if (-not $PSBoundParameters.ContainsKey("Cookie"))      { $Cookie      = [string](Get-Setting "Cookie" "") }
# Accept a value pasted with its header name ("Cookie: a=1; b=2")
$Cookie = ($Cookie -replace '^\s*cookie\s*:\s*', '').Trim()

$RequestHeaders = @{ Accept = "application/json" }

# Web session carrying the getpaird cookies ("name1=value1; name2=value2").
# getpaird may refresh them in its responses; the session keeps the new values.
function New-GetpairdSession {
    $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    if (-not $Cookie -or -not $Url) { return $session }
    $cookieHost = ([Uri]$Url).Host
    if ($Cookie -match '(^|;)\s*(expires|max-age|path|domain|samesite)\s*=') {
        throw "The Cookie in the .ini looks like a 'Set-Cookie' response header (it has expires/path/domain...). Copy the 'Cookie' REQUEST header of the 'data' request instead (see README)."
    }
    foreach ($part in $Cookie.Split(';')) {
        $eq = $part.IndexOf('=')
        if ($eq -lt 1) { continue }
        $name  = $part.Substring(0, $eq).Trim()
        $value = $part.Substring($eq + 1).Trim()
        try   { $session.Cookies.Add((New-Object System.Net.Cookie($name, $value, "/", $cookieHost))) }
        catch { throw "Invalid Cookie in the .ini near '$name': copy the full Cookie header value again." }
    }
    if ($session.Cookies.Count -eq 0) { throw "Cookie in the .ini contains no 'name=value' pair." }
    return $session
}
$WebSession = New-GetpairdSession

# Paths: relative to the current folder on the command line, to the .ini's folder otherwise
$OutputDir = if ($PSBoundParameters.ContainsKey("OutputDir")) { Resolve-FullPath $OutputDir $here }
             else { Resolve-FullPath ([string](Get-Setting "OutputDir" "output")) $iniDir }
$JsonFile  = if ($PSBoundParameters.ContainsKey("JsonFile"))  { Resolve-FullPath $JsonFile $here }
             else { Resolve-FullPath ([string](Get-Setting "JsonFile" "")) $iniDir }

# Checks
if ($Slot -notin 1..3)  { throw "Slot must be 1, 2 or 3 (got: $Slot) - see $ConfigFile" }
if ($IntervalSec -le 0) { throw "IntervalSec must be greater than 0 (got: $IntervalSec)" }
if (-not $JsonFile -and -not $Url) { throw "No Url set in $ConfigFile" }
if ($JsonFile -and -not (Test-Path -LiteralPath $JsonFile)) { throw "JsonFile not found: $JsonFile" }

$Utf8NoBom     = New-Object System.Text.UTF8Encoding($false)
$PairingFields = @("table", "p1", "p2", "p1_username", "p2_username", "p1_score", "p2_score",
                   "draws", "status", "bye", "p1_record", "p2_record", "p1_archetype", "p2_archetype")
$KnownKeys     = @("tournament", "round", "featured_slots", "pairings", "standings")

# Content already written, by path: avoids re-reading ~200 files from disk on every loop
$WrittenCache = @{}

if (-not (Test-Path $OutputDir)) { New-Item -ItemType Directory -Path $OutputDir | Out-Null }

# ----------------------------- Helpers -------------------------------

function ConvertTo-Text($Value) {
    if ($null -eq $Value)  { return "" }
    if ($Value -is [bool]) { return $Value.ToString().ToLower() }
    return [string]$Value
}

# Value of a property, or $null if the object is $null / has no such property
function Get-Prop($Object, [string] $Name) {
    if ($null -eq $Object) { return $null }
    $p = $Object.PSObject.Properties[$Name]
    if ($null -eq $p) { return $null }
    return $p.Value
}

# Recursively flattens a JSON object: { "a_b_0" = value }
function ConvertTo-FlatTable($InputObject, [string] $Prefix, [hashtable] $Result) {
    $isList = $InputObject -is [System.Collections.IEnumerable] -and $InputObject -isnot [string]
    $isObj  = $InputObject -is [System.Management.Automation.PSCustomObject]

    if ($isList -and @($InputObject).Count -gt 0) {
        $i = 0
        foreach ($item in $InputObject) {
            ConvertTo-FlatTable $item ($(if ($Prefix) { "${Prefix}_$i" } else { "$i" })) $Result
            $i++
        }
    }
    elseif ($isObj -and @($InputObject.PSObject.Properties).Count -gt 0) {
        foreach ($prop in $InputObject.PSObject.Properties) {
            ConvertTo-FlatTable $prop.Value ($(if ($Prefix) { "${Prefix}_$($prop.Name)" } else { $prop.Name })) $Result
        }
    }
    elseif ($Prefix) {
        # simple value, null, or empty list / object
        $Result[$Prefix] = if ($isList -or $isObj) { "" } else { ConvertTo-Text $InputObject }
    }
}

function ConvertTo-SafeFileName([string] $Name) {
    foreach ($c in [System.IO.Path]::GetInvalidFileNameChars()) { $Name = $Name.Replace([string]$c, "-") }
    return $Name
}

# Writes the file only if its content changed. Returns $true if written.
function Set-FileIfChanged([string] $Path, [string] $Content) {
    if (-not $WrittenCache.ContainsKey($Path) -and (Test-Path $Path)) {
        $WrittenCache[$Path] = [System.IO.File]::ReadAllText($Path, $Utf8NoBom)
    }
    if ($WrittenCache.ContainsKey($Path) -and $WrittenCache[$Path] -ceq $Content) { return $false }

    [System.IO.File]::WriteAllText($Path, $Content, $Utf8NoBom)
    $WrittenCache[$Path] = $Content
    return $true
}

# Life totals of both players in a match. API format:
#   life = { "pairing:<id>": { players: [ {registration_id, life, poison}, ... ] } }
#   (or [] when no life is tracked). Players are matched by p1_id / p2_id.
function Get-LifeValues($Pairing, $Life) {
    $entry = Get-Prop $Life "pairing:$(Get-Prop $Pairing 'id')"
    $v1 = ""; $v2 = ""
    foreach ($pl in @(Get-Prop $entry "players")) {
        if ($null -eq $pl) { continue }
        $id = [string]$pl.registration_id
        if     ($id -eq [string]$Pairing.p1_id) { $v1 = ConvertTo-Text $pl.life }
        elseif ($id -eq [string]$Pairing.p2_id) { $v2 = ConvertTo-Text $pl.life }
    }
    return @($v1, $v2)
}

# Adds a match's fields with a prefix (e.g. "table255_").
# If $Pairing is $null, the files are still created, but empty.
function Add-Pairing([hashtable] $Result, [string] $Prefix, $Pairing, $Life) {
    foreach ($f in $PairingFields) { $Result["$Prefix$f"] = ConvertTo-Text (Get-Prop $Pairing $f) }

    $lv = Get-LifeValues $Pairing $Life
    $Result["${Prefix}p1_life"] = $lv[0]
    $Result["${Prefix}p2_life"] = $lv[1]
    $Result["${Prefix}score"]   = if ($null -ne $Pairing) { "{0} - {1}" -f $Pairing.p1_score, $Pairing.p2_score } else { "" }
}

function Format-Duration([TimeSpan] $ts) {
    if ($ts.TotalSeconds -lt 0) { $ts = [TimeSpan]::Zero }
    return "{0:00}:{1:00}" -f [int][math]::Floor($ts.TotalMinutes), $ts.Seconds
}

# Time left in the round (mm:ss), recomputed on every loop
function Get-RoundTimer($Round) {
    $paused = Get-Prop $Round "timer_paused_remaining"
    if ($null -ne $paused) {
        # paused: value assumed to be in seconds
        if ($paused -is [ValueType]) { return Format-Duration ([TimeSpan]::FromSeconds([double]$paused)) }
        return [string]$paused
    }

    $raw = Get-Prop $Round "timer_ends_at"
    if ($null -eq $raw) { return "" }
    try {
        $end = if ($raw -is [datetime]) { [DateTimeOffset]$raw.ToUniversalTime() }
               else { [DateTimeOffset]::Parse([string]$raw, [Globalization.CultureInfo]::InvariantCulture) }
    } catch { return "" }
    return Format-Duration ($end - [DateTimeOffset]::UtcNow)
}

# --------------------------- Build files -----------------------------
# Returns { file_name_without_extension = content }
function Build-Files($Json) {
    $r    = @{}
    $life = $Json.life

    # Tournament
    foreach ($f in @("name", "game", "format", "status", "twitch_channel")) {
        $r["tournament_$f"] = ConvertTo-Text (Get-Prop $Json.tournament $f)
    }

    # Round
    $round = $Json.round
    $r["round_number"] = ConvertTo-Text (Get-Prop $round "round_number")
    $r["round_label"]  = ConvertTo-Text (Get-Prop $round "display_label")
    $r["round_status"] = ConvertTo-Text (Get-Prop $round "status")
    $r["round_timer"]  = Get-RoundTimer $round

    # Featured matches (slots 1 to 3)
    foreach ($n in 1..3) {
        Add-Pairing $r "slot${n}_" (Get-Prop $Json.featured_slots "$n") $life
    }

    # Shortcuts for the chosen slot
    $r["player1_name"] = $r["slot${Slot}_p1"]
    $r["player2_name"] = $r["slot${Slot}_p2"]
    $r["player1_life"] = $r["slot${Slot}_p1_life"]
    $r["player2_life"] = $r["slot${Slot}_p2_life"]

    # Pairings: all tables in a single file (pairings.txt), one line per table
    $lines = New-Object System.Collections.Generic.List[string]
    $index = 0
    foreach ($p in @($Json.pairings)) {
        if ($null -eq $p) { continue }
        $table = if ($null -ne $p.table) { [string]$p.table } else { "i$index" }
        $index++
        if ($p.bye -eq $true) { $lines.Add(("Table {0} : {1} (BYE)" -f $table, $p.p1)) }
        else                  { $lines.Add(("Table {0} : {1}  {2} - {3}  {4}" -f $table, $p.p1, $p.p1_score, $p.p2_score, $p.p2)) }
    }
    $r["pairings"] = $lines -join "`r`n"

    # Standings: all players in a single file (standings.txt), one line per player
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($s in @($Json.standings)) {
        if ($null -eq $s) { continue }
        $lines.Add(("{0}. {1}  {2}  ({3} pts)" -f $s.rank, $s.name, $s.record, $s.match_points))
    }
    $r["standings"] = $lines -join "`r`n"

    # Rest of the JSON (mode, life, config, ...) flattened, without overwriting the above
    $generic = @{}
    foreach ($prop in $Json.PSObject.Properties) {
        if ($KnownKeys -notcontains $prop.Name) { ConvertTo-FlatTable $prop.Value $prop.Name $generic }
    }
    foreach ($k in $generic.Keys) { if (-not $r.ContainsKey($k)) { $r[$k] = $generic[$k] } }

    return $r
}

# ---------------------------- One update -----------------------------
function Invoke-Update {
    if ($JsonFile) {
        $rawText = [System.IO.File]::ReadAllText($JsonFile, [System.Text.Encoding]::UTF8)
    } else {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 15 -Headers $RequestHeaders -WebSession $WebSession
        } catch [System.Net.WebException] {
            $code = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 0 }
            if ($code -eq 429) {
                # Rate limited: wait as long as the server asks (Retry-After, in seconds), 10 s by default
                $retry = 0
                if (-not [int]::TryParse([string]$_.Exception.Response.Headers["Retry-After"], [ref]$retry) -or $retry -le 0) { $retry = 10 }
                $script:PauseUntil = [DateTime]::UtcNow.AddSeconds($retry)
                throw "getpaird says too many requests (429): pausing $retry s. If this keeps happening, raise IntervalSec in the .ini."
            }
            if ($code -in 401, 403) {
                $script:WebSession = New-GetpairdSession
                if ($Cookie) { throw "getpaird refused access ($code): the Cookie in the .ini has expired or is invalid. Copy a fresh one from your browser." }
                throw "getpaird refused access ($code): this overlay requires login. Set Cookie in the .ini (see README) or check the Url."
            }
            throw
        }
        # Explicit UTF-8 decoding (otherwise accents break in PowerShell 5.1)
        $rawText = [System.Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())
        # A revoked / private overlay link redirects to the getpaird login page (HTML, not JSON)
        if ($response.BaseResponse.ResponseUri.AbsolutePath -like "*/login*") {
            # The login page swaps our cookies for a guest session: start again from the .ini value
            $script:WebSession = New-GetpairdSession
            if ($Cookie) { throw "getpaird redirects to its login page: the Cookie in the .ini has expired or is invalid. Copy a fresh one from your browser." }
            throw "Overlay link not accessible: getpaird redirects to its login page. Check the Url, or set Cookie in the .ini (see README)."
        }
        if ($rawText.TrimStart() -notmatch '^[\{\[]') {
            throw "The overlay did not return JSON (got: $($response.Headers['Content-Type'])). Check the Url in the .ini."
        }
    }
    $json = $rawText | ConvertFrom-Json

    if ($SaveRawJson) { [void](Set-FileIfChanged (Join-Path $OutputDir "data.json") $rawText) }

    $files   = Build-Files $json
    $keep    = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    $updated = 0
    foreach ($key in $files.Keys) {
        $name = (ConvertTo-SafeFileName $key) + ".txt"
        [void]$keep.Add($name)
        if (Set-FileIfChanged (Join-Path $OutputDir $name) ([string]$files[$key])) { $updated++ }
    }

    $removed = 0
    if ($CleanStale) {
        foreach ($f in Get-ChildItem -Path $OutputDir -Filter "*.txt" -File) {
            if ($keep.Contains($f.Name)) { continue }
            Remove-Item -LiteralPath $f.FullName -Force
            $WrittenCache.Remove($f.FullName)
            $removed++
        }
    }

    return [pscustomobject]@{ Total = $files.Count; Updated = $updated; Removed = $removed }
}

# ----------------------------- Main loop -----------------------------
$source = if ($JsonFile) { "file $JsonFile" } else { "the overlay API" }
Write-Host "Config: $ConfigFile"
Write-Host "Reading every $IntervalSec s from $source (slot: $Slot). Press Ctrl+C to stop."
Write-Host "Output folder: $OutputDir"
if ($Cookie -and -not $JsonFile) { Write-Host "Using the getpaird session cookie from the config (value not shown)." }

$lastError = $null
$clock = [System.Diagnostics.Stopwatch]::new()
$PauseUntil = [DateTime]::MinValue   # set when getpaird answers 429 (too many requests)
while ($true) {
    $pause = ($PauseUntil - [DateTime]::UtcNow).TotalMilliseconds
    if ($pause -gt 0) { Start-Sleep -Milliseconds ([int]$pause) }
    $clock.Restart()
    $now = Get-Date -Format "HH:mm:ss"
    try {
        $res = Invoke-Update
        if ($null -ne $lastError) { Write-Host "[$now] Connection restored." -ForegroundColor Green; $lastError = $null }
        # Only log iterations that change something (the timer changes every second)
        if ($Once -or $res.Updated -gt 0 -or $res.Removed -gt 0) {
            Write-Host ("[{0}] {1} file(s), {2} updated, {3} removed" -f $now, $res.Total, $res.Updated, $res.Removed)
        }
    }
    catch {
        $msg = $_.Exception.Message
        # One line per distinct error, so the console is not flooded
        if ($msg -ne $lastError) { Write-Warning "[$now] Error: $msg" }
        $lastError = $msg
    }

    if ($Once) { break }
    # Wait only for what is left of the interval, so a refresh starts every IntervalSec
    # (if the request took longer than IntervalSec, the next one starts right away)
    $wait = [int]($IntervalSec * 1000 - $clock.ElapsedMilliseconds)
    if ($wait -gt 0) { Start-Sleep -Milliseconds $wait }
}
