$pw = -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 20 | % {[char]$_}); $sec = ConvertTo-SecureString ($pw + 'aA1!') -AsPlainText -Force
New-LocalUser -Name plain -Password $sec | Out-Null
$cred = New-Object System.Management.Automation.PSCredential('plain', $sec)
$dir = 'C:\plain'; New-Item -ItemType Directory $dir | Out-Null; icacls $dir /grant 'plain:(OI)(CI)F' | Out-Null
$s = (Get-Process svchost | Select-Object -First 1).Id; $l = (Get-Process lsass).Id; $n = $PID
@"
whoami
foreach (`$p in @(@('svchost',$s),@('lsass',$l),@('process of another user',$n),@('own',`$PID))) {
  `$g = try { (Get-Process -Id `$p[1] -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o') } catch { 'NOTHING: ' + `$_.Exception.Message }
  `$c = try { (Get-CimInstance Win32_Process -Filter "ProcessId=`$(`$p[1])" -ErrorAction Stop).CreationDate.ToUniversalTime().ToString('o') } catch { 'NOTHING: ' + `$_.Exception.Message }
  "`$(`$p[0]) | Get-Process: `$g | Win32_Process: `$c"
}
"@ | Set-Content "$dir\q.ps1"
Start-Process powershell.exe -Credential $cred -WorkingDirectory $dir -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$dir\q.ps1" -RedirectStandardOutput "$dir\out.txt" -RedirectStandardError "$dir\err.txt"
Get-Content "$dir\out.txt","$dir\err.txt" | % { "PLAIN $_" }
Remove-LocalUser plain
