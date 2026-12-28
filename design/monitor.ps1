# Physical size and current resolution of the active monitors, from their EDID.
$mode = Get-CimInstance Win32_VideoController | Where-Object CurrentHorizontalResolution | Select-Object -First 1
$list = Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBasicDisplayParams | Where-Object Active | ForEach-Object {
  $e = (Get-ItemProperty ("HKLM:\SYSTEM\CurrentControlSet\Enum\" + ($_.InstanceName -replace '_\d+$', '') + "\Device Parameters")).EDID
  @{ px = $e[56] + (($e[58] -shr 4) * 256); mm = $e[66] + (($e[68] -shr 4) * 256) }
}
$list = @($list)
if ($list.Count -eq 1) { $list[0].px = [int]$mode.CurrentHorizontalResolution }
ConvertTo-Json -Compress -InputObject $list
