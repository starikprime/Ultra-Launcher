#requires -Version 5.1
<#
.SYNOPSIS
Читает локальный журнал Ultra Core и сравнивает интервалы по режиму генерации кадров.
.DESCRIPTION
Работает с прежними журналами и сборкой ultra-150-stage2. Файлы не изменяет.
Адрес лога можно задать через -LogPath. Для всех сцен задайте -MinDraws 0.
Один вызов читает один файл, внутри него запуски разделяются строкой Play.
Разные режимы и переходные окна учитываются отдельно. P95 в итогах означает
медиану P95 отдельных окон, а не общий процентиль всех кадров.
#>
[CmdletBinding()]
param(
    [string]$LogPath = (Join-Path $PWD 'logs\launcher.log'),
    [ValidateRange(0, 1000000)][int]$MinDraws = 1000,
    [switch]$AsJson
)
$ErrorActionPreference = 'Stop'
$full = (Get-Item -LiteralPath $LogPath -ErrorAction Stop).FullName

function Get-WindowMedian($items, [double]$scale=1) {
    if ($null -eq $items -or $items.Count -eq 0) { return $null }
    [double[]]$copy = $items.ToArray()
    [array]::Sort($copy)
    $hi = [int][math]::Floor($copy.Count / 2)
    $lo = [int][math]::Floor(($copy.Count - 1) / 2)
    return [math]::Round(($copy[$lo] + $copy[$hi]) / (2 * $scale), 3)
}

function New-TimingRun([int]$number) {
    return [ordered]@{
        Run = $number
        Fps = [Collections.Generic.List[double]]::new()
        Prep = [Collections.Generic.List[double]]::new()
        Draws = [Collections.Generic.List[double]]::new()
        Ngx = 0; Gpu900 = 0; Gpu900Ngx = 0; Gpu250 = 0; Gpu250Ngx = 0
        MaxRead = 0; MaxPoll = 0; MaxSample = 0; MaxFrame = 0.0; MaxPso = 0.0
        LongFrames = 0; Mixed = 0; Incomplete = 0; WithoutTicks = 0
        Groups = [ordered]@{}
    }
}

function New-TimingGroup([string]$mode) {
    return [ordered]@{
        Mode = $mode; Windows = 0; Reads = 0; Pairs = 0; Ticks = 0
        Ngx = 0; Shown = 0L; Samples = 0L; Presents = 0L; Resets = 0; Deferred = 0
        Read95 = [Collections.Generic.List[double]]::new()
        Next95 = [Collections.Generic.List[double]]::new()
        Tick95 = [Collections.Generic.List[double]]::new()
        Fps = [Collections.Generic.List[double]]::new()
    }
}

function Get-LogTime([string]$line) {
    if ($line -match '(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)') {
        return [DateTimeOffset]::Parse($Matches[1], [Globalization.CultureInfo]::InvariantCulture).UtcTicks
    }
    return 0L
}

$runs = [Collections.Generic.List[object]]::new()
$run = $null
$lastErrorTime = 0L
$draws = -1
$fps = 0.0
$hitch = [regex]'dt_ms=([\d.]+).*?gpu_wait_ms=([\d.]+).*?pso_wait_ms=([\d.]+).*?\bdraws=(\d+)'
$fields = [regex]'(\w+)="?([A-Za-z0-9_.-]+)"?'
# FileShare.ReadWrite permits inspection during an active recording.
$stream = [IO.File]::Open($full, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
$reader = [IO.StreamReader]::new($stream)
try {
    while ($null -ne ($line = $reader.ReadLine())) {
        if ($line.StartsWith('[launcher] Play ') -and !$line.StartsWith('[launcher] Play finished')) {
            $run = New-TimingRun ($runs.Count + 1)
            $runs.Add($run)
            $lastErrorTime = 0L
            $draws = -1
            $fps = 0.0
            continue
        }
        if (!$run) {
            if (!$line.Contains('larp_gpu::') -and !$line.Contains('input: CPU timing')) { continue }
            $run = New-TimingRun 1
            $runs.Add($run)
        }
        if ($line.Contains('[sl.dlss_g] NGX evaluate feature failed 0xbad00001') -and $line.Contains('ERROR')) {
            $run.Ngx++
            $lastErrorTime = Get-LogTime $line
        } elseif ($line.Contains('DLSS-G: repeated NGX evaluate failures') -and $line -match 'ngx_errors=(\d+)') {
            # The first occurrence was already logged separately.
            $run.Ngx += [math]::Max(0, [int]$Matches[1] - 1)
        } elseif ($line.Contains('hitch: frame interval exceeded threshold')) {
            $hit = $hitch.Match($line)
            if (!$hit.Success -or [int]$hit.Groups[4].Value -lt $MinDraws) { continue }
            $dt = [double]$hit.Groups[1].Value
            $wait = [double]$hit.Groups[2].Value
            $run.MaxFrame = [math]::Max($run.MaxFrame, $dt)
            $run.MaxPso = [math]::Max($run.MaxPso, [double]$hit.Groups[3].Value)
            if ($dt -ge 250) { $run.LongFrames++ }
            if ($wait -lt 250) { continue }
            if ($line -match '\bngx_errors=(\d+)') {
                $same = [int]$Matches[1] -gt 0
            } else {
                # Previous builds logged every failure. Match its timestamp
                # to this frame interval. Coincidence does not establish cause.
                $now = Get-LogTime $line
                $same = $lastErrorTime -gt 0 -and $lastErrorTime -le $now -and ($now - $lastErrorTime) -le $dt * 10000
            }
            $run.Gpu250++
            if ($same) { $run.Gpu250Ngx++ }
            if ($wait -ge 900) {
                $run.Gpu900++
                if ($same) { $run.Gpu900Ngx++ }
            }
        } elseif ($line.Contains(' fps, ') -and $line -match '([\d.]+) fps, .*?\(([\d.]+) ms preparing: .*? (\d+) draws/frame') {
            $fps = [double]$Matches[1]
            $prep = [double]$Matches[2]
            $draws = [int]$Matches[3]
            if ($draws -lt $MinDraws) { continue }
            $run.Fps.Add($fps)
            $run.Prep.Add($prep)
            $run.Draws.Add($draws)
        } elseif ($line.Contains('input: long gaps') -and $draws -ge $MinDraws -and
            $line -match 'publish_gap_ms=(\d+) read_gap_ms=(\d+) mnk_sample_ms=(\d+)') {
            $run.MaxPoll = [math]::Max($run.MaxPoll,[int]$Matches[1])
            $run.MaxRead = [math]::Max($run.MaxRead,[int]$Matches[2])
            $run.MaxSample = [math]::Max($run.MaxSample,[int]$Matches[3])
        } elseif ($line.Contains('input: CPU timing') -and $draws -ge $MinDraws) {
            $row = @{}
            foreach ($pair in $fields.Matches($line)) {
                $row[$pair.Groups[1].Value] = $pair.Groups[2].Value
            }
            if ($row.mixed -ne 'false' -or [int]$row.target_x -eq 0) { $run.Mixed++; continue }
            if ([int]$row.ticks -eq 0) { $run.WithoutTicks++; continue }
            if ($row.capped -ne 'false' -or [int]$row.skipped -ne 0) { $run.Incomplete++; continue }
            $mode = "$($row.fg) x$($row.target_x)"
            if ($row.ContainsKey('observed_min') -and $row.fg -ne 'off') {
                if ([int]$row.observed_samples -eq 0) { $mode += ' (SDK n/a)' }
                elseif ($row.observed_min -eq $row.observed_max) { $mode += " (SDK x$($row.observed_min))" }
                else { $mode += ' (SDK variable)' }
            }
            if (!$run.Groups.Contains($mode)) { $run.Groups[$mode] = New-TimingGroup $mode }
            $group = $run.Groups[$mode]
            $group.Windows++
            $group.Fps.Add($fps)
            $group.Reads += [int]$row.reads
            $group.Pairs += [int]$row.pairs
            $group.Ticks += [int]$row.ticks
            $group.Presents += [long]$row.presents
            $group.Samples += [long]$row.observed_samples
            $group.Shown += [long]$row.observed_total
            $group.Ngx += [int]$row.ngx_errors
            $group.Resets += [int]$row.history_resets
            $group.Deferred += [int]$row.preload_deferrals
            if ([int]$row.reads -gt 0) { $group.Read95.Add([double]$row.read_p95_us) }
            if ([int]$row.pairs -gt 0) { $group.Next95.Add([double]$row.next_p95_us) }
            $group.Tick95.Add([double]$row.tick_p95_us)
        }
    }
} finally {
    $reader.Dispose()
    $stream.Dispose()
}
if (!$runs.Count) { throw 'Не найдено строк Ultra Core.' }
$result = foreach ($run in $runs) {
    $groups = foreach ($g in $run.Groups.Values) {
        [pscustomobject][ordered]@{
            Mode = $g.Mode; Windows = $g.Windows; Ticks = $g.Ticks; Reads = $g.Reads; Pairs = $g.Pairs
            MedianFps = Get-WindowMedian $g.Fps
            MedianTickP95ms = Get-WindowMedian $g.Tick95 1000
            MedianReadP95ms = Get-WindowMedian $g.Read95 1000
            MedianNextPresentP95ms = Get-WindowMedian $g.Next95 1000
            ObservedX = if ($g.Samples) { [math]::Round($g.Shown / $g.Samples, 3) } else { $null }
            ObservedSamples = $g.Samples; Presents = $g.Presents
            NgxErrors = $g.Ngx; HistoryResets = $g.Resets; PreloadDeferrals = $g.Deferred
        }
    }
    [pscustomobject][ordered]@{
        Run = $run.Run; MinDraws = $MinDraws; Windows = $run.Fps.Count
        MedianFps = Get-WindowMedian $run.Fps
        MedianPrepMs = Get-WindowMedian $run.Prep
        MedianDraws = Get-WindowMedian $run.Draws
        MaxLongReadMs = $run.MaxRead; MaxLongPollMs = $run.MaxPoll; MaxLongSampleMs = $run.MaxSample
        LongFrames250 = $run.LongFrames; MaxLoggedFrameMs = $run.MaxFrame; MaxLoggedPsoWaitMs = $run.MaxPso
        NgxErrorsAllScenes = $run.Ngx
        GpuWait250 = $run.Gpu250; GpuWait250WithNgx = $run.Gpu250Ngx
        GpuWait900 = $run.Gpu900; GpuWait900WithNgx = $run.Gpu900Ngx
        Mixed = $run.Mixed; Incomplete = $run.Incomplete; WithoutTicks = $run.WithoutTicks
        Modes = @($groups)
    }
}
if ($AsJson) {
    ConvertTo-Json -InputObject @($result) -Depth 6
} else {
    foreach ($record in $result) {
        $record | Select-Object -Property * -ExcludeProperty Modes | Format-List
        if ($record.Modes.Count) { $record.Modes | Format-List }
    }
    Write-Output 'Ноль в MaxLong означает отсутствие зарегистрированной паузы от 250 мс.'
    Write-Output 'Замеры CPU заканчиваются на следующем Present. Они не измеряют задержку монитора.'
}
