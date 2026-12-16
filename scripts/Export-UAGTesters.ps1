[CmdletBinding()]
param([switch]$OpenFolder)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function Assert-NotReparse([string]$Path) {
  $item = Get-Item -LiteralPath $Path -Force
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
    throw 'Redirected export folder refused.'
  }
}
function Ensure-PrivateDirectory([string]$Path) {
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().User
  $system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
  if (!(Test-Path -LiteralPath $Path)) {
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $acl.SetOwner($user)
    $acl.SetAccessRuleProtection($true,$false)
    $inherit = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
    foreach ($sid in @($user,$system)) {
      $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,[Security.AccessControl.FileSystemRights]::FullControl,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
      $acl.AddAccessRule($rule)
    }
    [IO.Directory]::CreateDirectory($Path,$acl) | Out-Null
  }
  Assert-NotReparse $Path
  $current = Get-Acl -LiteralPath $Path
  if ($current.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $user.Value -or !$current.AreAccessRulesProtected) {
    throw 'Export folder is not exclusively controlled by this Windows user.'
  }
  foreach ($rule in $current.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    if ($rule.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and $rule.IdentityReference.Value -notin @($user.Value,$system.Value)) {
      throw 'Export folder permits another identity. No addresses exported.'
    }
  }
}
$script = Join-Path $PSScriptRoot 'uag_beta_export.cjs'
$test = Join-Path $PSScriptRoot '../functions/tests/uag_beta_export_test.js'
& node --test $test
if ($LASTEXITCODE -ne 0) { throw 'CSV export self-tests failed. No addresses exported.' }
$root = Join-Path $env:LOCALAPPDATA 'UAG-Tester-Exports'
Assert-NotReparse $env:LOCALAPPDATA
Ensure-PrivateDirectory $root
$out = Join-Path $root ((Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,8))
Ensure-PrivateDirectory $out
$success = $false
try {
  $token = (& gcloud auth print-access-token | Out-String).Trim()
  if ($LASTEXITCODE -ne 0 -or !$token) { throw 'Authorised Google Cloud login required. No addresses exported.' }
  $env:UAG_BETA_EXPORT_TOKEN = $token
  & node $script $out
  if ($LASTEXITCODE -ne 0) { throw 'Export failed. No completed CSV.' }
  $success = $true
} finally {
  Remove-Item Env:\UAG_BETA_EXPORT_TOKEN -ErrorAction SilentlyContinue
  Remove-Variable token -ErrorAction SilentlyContinue
  if (!$success -and (Test-Path -LiteralPath $out)) {
    Assert-NotReparse $out
    Remove-Item -LiteralPath $out -Recurse -Force
  }
}
Write-Host "Private export: $out" -ForegroundColor Green
Write-Host 'Use only the appropriate *-google-play.csv file. Upload replaces the selected Google Play list.'
if ($OpenFolder) { Invoke-Item -LiteralPath $out }
