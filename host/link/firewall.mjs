import { spawn } from 'node:child_process';

const quote = value => `'${String(value).replaceAll("'", "''")}'`;
const powershell = (script, timeout) => new Promise((resolve, reject) => {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  const timer = setTimeout(() => { child.kill(); reject(new Error('Windows did not answer in time.')); }, timeout);
  child.once('error', error => { clearTimeout(timer); reject(error); });
  child.once('close', code => { clearTimeout(timer); code === 0 ? resolve(output.trim()) : reject(new Error('Windows did not complete the request.')); });
});
// The firewall's COM interface answers in codes, the same in every Windows language: direction 1 in, action 0 block, protocol 6 TCP, 256 any.
const inspect = (program, port) => `$ErrorActionPreference='Stop'; $program=${quote(program)}; $port=${port}
$policy=New-Object -ComObject HNetCfg.FwPolicy2; $current=$policy.CurrentProfileTypes; $on=$false
foreach($profile in 1,2,4){ if(($current -band $profile) -and $policy.FirewallEnabled($profile)){ $on=$true } }
$allow=$false; $block=$false
if($on){ foreach($rule in $policy.Rules){
  if(-not $rule.Enabled -or $rule.Direction -ne 1 -or -not ($rule.Profiles -band $current)){ continue }
  if($rule.Protocol -ne 6 -and $rule.Protocol -ne 256){ continue }
  if($rule.ServiceName){ continue }
  $named=$rule.ApplicationName; if($named -and [Environment]::ExpandEnvironmentVariables($named) -ne $program){ continue }
  $fits=$false; foreach($part in ([string]$rule.LocalPorts).Split(',')){ $range=$part.Trim().Split('-')
    if($part.Trim() -in '','*'){ $fits=$true } elseif($range.Count -eq 2 -and $range[0] -match '^\\d+$' -and $range[1] -match '^\\d+$'){ if([int]$range[0] -le $port -and $port -le [int]$range[1]){ $fits=$true } } elseif($part.Trim() -eq [string]$port){ $fits=$true } }
  if(-not $fits -or (-not $named -and $rule.LocalPorts -in '*','',$null)){ continue }
  if($rule.Action -eq 0){ $block=$true } elseif($rule.RemoteAddresses -eq '*' -or $rule.RemoteAddresses -match 'LocalSubnet'){ $allow=$true }
} }
if(-not $on){'open'} elseif($block){'blocked'} elseif($allow){'open'} else {'closed'}`;
// Windows adds blocking rules for a program by itself when its own question is dismissed, and those win over any allowing rule.
const rule = (program, port) => `$ErrorActionPreference='Stop'; Get-NetFirewallApplicationFilter -Program ${quote(program)} -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Block' } | Remove-NetFirewallRule; Get-NetFirewallRule -Name LocalFlow-Phone -ErrorAction SilentlyContinue | Remove-NetFirewallRule; New-NetFirewallRule -Name LocalFlow-Phone -DisplayName 'LocalFlow Phone' -Direction Inbound -Action Allow -Program ${quote(program)} -Protocol TCP -LocalPort ${port} -RemoteAddress LocalSubnet -Profile Any | Out-Null`;

export const firewall = process.platform !== 'win32' ? null : {
  /** 'open', 'closed' (no rule yet) or 'blocked' (a rule refuses this program). */
  async check(port) { const result = await powershell(inspect(process.execPath, port), 30_000); if (!['open', 'closed', 'blocked'].includes(result)) throw new Error('Windows Firewall could not be read.'); return result; },
  // Windows asks the owner before this runs; the rule covers this program, this port and the home network only, and replaces the ones that block this program.
  allow: port => powershell(`$ErrorActionPreference='Stop'; $done=Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-NonInteractive','-Command',${quote(`"${rule(process.execPath, port)}"`)}; exit $done.ExitCode`, 180_000).catch(() => { throw new Error('The rule was not added. Approve the Windows prompt to add it.'); }),
};
