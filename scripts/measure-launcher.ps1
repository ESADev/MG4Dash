[CmdletBinding()]
param(
    [string]$Adb = 'adb',
    [Parameter(Mandatory)][string]$Serial,
    [Parameter(Mandatory)][string]$Package,
    [Parameter(Mandatory)][string]$Label,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [ValidateRange(1, 10000)][int]$SampleCount = 5,
    [ValidateRange(0, 3600)][int]$SampleDelaySeconds = 5,
    [ValidateRange(1, 3600)][int]$WindowSeconds = 10
)
$ErrorActionPreference = 'Stop'
if ($Package -notmatch '^[A-Za-z0-9_.]+$') { throw 'Invalid package name.' }
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$dir = (Resolve-Path -LiteralPath $OutputDirectory).Path
$raw = Join-Path $dir 'raw'
New-Item -ItemType Directory -Force -Path $raw | Out-Null
function Invoke-AdbCapture([string]$Name, [string[]]$AdbArgs) {
    $text = @(& $Adb -s $Serial @AdbArgs 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    $text | Set-Content -LiteralPath (Join-Path $raw "$Name.txt") -Encoding UTF8
    return @{ Lines = $text; ExitCode = $code }
}
function Get-CpuSnapshot([string]$Name, [object[]]$Processes) {
    $system = Invoke-AdbCapture "$Name-system" @('shell', 'cat', '/proc/stat')
    $total = $null; $cores = 0
    foreach ($line in $system.Lines) {
        if ($line -match '^cpu\s+(.+)$') {
            $fields = @($Matches[1] -split '\s+' | Where-Object { $_ -match '^\d+$' })
            # guest and guest_nice are already included in user/nice.
            if ($fields.Count -ge 4) {
                $total = [long]0
                for ($i = 0; $i -lt [Math]::Min(8, $fields.Count); $i++) { $total += [long]$fields[$i] }
            }
        } elseif ($line -match '^cpu\d+\s') { $cores++ }
    }
    $ticks = @{}
    foreach ($process in $Processes) {
        $result = Invoke-AdbCapture "$Name-pid-$($process.Pid)" @('shell', 'cat', "/proc/$($process.Pid)/stat")
        $line = $result.Lines | Where-Object { $_ -match '^\d+\s+\(.*\)\s+' } | Select-Object -First 1
        if ($line -and $line -match '^\d+\s+\(.*\)\s+(.+)$') {
            $fields = @($Matches[1] -split '\s+')
            if ($fields.Count -gt 19 -and $fields[11] -match '^\d+$' -and $fields[12] -match '^\d+$' -and $fields[19] -match '^\d+$') {
                $ticks["$($process.Pid)"] = @{ Ticks = ([long]$fields[11] + [long]$fields[12]); StartTime = $fields[19] }
            }
        }
    }
    return @{ Total = $total; Cores = $cores; Ticks = $ticks }
}
$metadata = [ordered]@{
    label = $Label; serial = $Serial; package = $Package; startedUtc = [DateTime]::UtcNow.ToString('o')
    sampleCount = $SampleCount; sampleDelaySeconds = $SampleDelaySeconds; windowSeconds = $WindowSeconds
    note = 'Caller controls app start, navigation and settling. PSS is in KiB. CPU core percent is 100% per fully utilized core.'
}
foreach ($entry in @(
    @{ Name = 'sdk'; Args = @('shell', 'getprop', 'ro.build.version.sdk') },
    @{ Name = 'wm-size'; Args = @('shell', 'wm', 'size') },
    @{ Name = 'wm-density'; Args = @('shell', 'wm', 'density') },
    @{ Name = 'window-animation'; Args = @('shell', 'settings', 'get', 'global', 'window_animation_scale') },
    @{ Name = 'transition-animation'; Args = @('shell', 'settings', 'get', 'global', 'transition_animation_scale') },
    @{ Name = 'animator-duration'; Args = @('shell', 'settings', 'get', 'global', 'animator_duration_scale') }
)) {
    $result = Invoke-AdbCapture $entry.Name $entry.Args
    $metadata[$entry.Name] = @{ exitCode = $result.ExitCode; output = @($result.Lines) }
}
$samples = @()
for ($sample = 1; $sample -le $SampleCount; $sample++) {
    $stamp = [DateTime]::UtcNow.ToString('o')
    $ps = Invoke-AdbCapture "sample-$sample-ps" @('shell', 'ps', '-A', '-o', 'PID,NAME')
    $processes = @()
    foreach ($line in $ps.Lines) {
        if ($line -match '^\s*(\d+)\s+(\S+)\s*$') {
            $pidValue = [int]$Matches[1]; $name = $Matches[2]
            if ($name -ceq $Package -or $name.StartsWith("${Package}:", [StringComparison]::Ordinal)) {
                $processes += [pscustomobject]@{ Pid = $pidValue; Name = $name }
            }
        }
    }
    $start = Get-CpuSnapshot "sample-$sample-cpu-start" $processes
    $memory = @()
    foreach ($process in $processes) {
        $mem = Invoke-AdbCapture "sample-$sample-mem-$($process.Pid)" @('shell', 'dumpsys', 'meminfo', "$($process.Pid)")
        $pss = $null
        foreach ($line in $mem.Lines) {
            if ($line -match '^\s*TOTAL\s+(\d+)\b') { $pss = [long]$Matches[1]; break }
        }
        $memory += [pscustomobject]@{ pid = $process.Pid; name = $process.Name; pssKiB = $pss; status = $(if ($null -eq $pss) { 'unavailable' } else { 'ok' }) }
    }
    Start-Sleep -Seconds $WindowSeconds
    $end = Get-CpuSnapshot "sample-$sample-cpu-end" $processes
    $cpu = @(); $totalDelta = if ($null -ne $start.Total -and $null -ne $end.Total) { $end.Total - $start.Total } else { 0 }
    foreach ($process in $processes) {
        $key = "$($process.Pid)"; $pct = $null; $share = $null
        if ($totalDelta -gt 0 -and $start.Cores -gt 0 -and $start.Ticks.ContainsKey($key) -and $end.Ticks.ContainsKey($key)) {
            $a = $start.Ticks[$key]; $b = $end.Ticks[$key]
            if ($a.StartTime -eq $b.StartTime -and $b.Ticks -ge $a.Ticks) {
                $share = [Math]::Round(100.0 * ($b.Ticks - $a.Ticks) / $totalDelta, 3)
                $pct = [Math]::Round(100.0 * ($b.Ticks - $a.Ticks) * $start.Cores / $totalDelta, 3)
            }
        }
        $cpu += [pscustomobject]@{ pid = $process.Pid; name = $process.Name; corePercent = $pct; systemPercent = $share; status = $(if ($null -eq $pct) { 'unavailable' } else { 'ok' }) }
    }
    $validMemory = @($memory | Where-Object { $null -ne $_.pssKiB })
    $validCpu = @($cpu | Where-Object { $null -ne $_.corePercent })
    $samples += [pscustomobject]@{
        timestampUtc = $stamp; processDiscoveryStatus = $(if ($ps.ExitCode -ne 0) { 'unavailable' } elseif ($processes.Count -eq 0) { 'no matching processes or unsupported ps output' } else { 'ok' })
        memory = $memory; totalPssKiB = $(if ($processes.Count -gt 0 -and $validMemory.Count -eq $processes.Count) { ($validMemory | Measure-Object pssKiB -Sum).Sum } else { $null })
        cpu = $cpu; totalCpuCorePercent = $(if ($processes.Count -gt 0 -and $validCpu.Count -eq $processes.Count) { [Math]::Round(($validCpu | Measure-Object corePercent -Sum).Sum, 3) } else { $null })
    }
    if ($sample -lt $SampleCount -and $SampleDelaySeconds -gt 0) { Start-Sleep -Seconds $SampleDelaySeconds }
}
$pssValues = @($samples | Where-Object { $null -ne $_.totalPssKiB } | ForEach-Object { $_.totalPssKiB })
$cpuValues = @($samples | Where-Object { $null -ne $_.totalCpuCorePercent } | ForEach-Object { $_.totalCpuCorePercent })
$result = [ordered]@{
    metadata = $metadata; samples = $samples
    summary = @{ pssValidSamples = $pssValues.Count; meanPssKiB = $(if ($pssValues.Count) { [Math]::Round(($pssValues | Measure-Object -Average).Average, 2) } else { $null }); cpuValidSamples = $cpuValues.Count; meanCpuCorePercent = $(if ($cpuValues.Count) { [Math]::Round(($cpuValues | Measure-Object -Average).Average, 3) } else { $null }) }
}
$result | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $dir 'summary.json') -Encoding UTF8
Write-Host "Measurement saved to $dir"
