# Owner-only desktop dashboard; no public HTTP endpoint.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object Windows.Forms.Form
$form.Text = 'UAG | Private administration'
$form.Size = New-Object Drawing.Size(900,720)
$form.StartPosition = 'CenterScreen'
$panel = New-Object Windows.Forms.FlowLayoutPanel
$panel.Dock = 'Fill'; $panel.FlowDirection = 'TopDown'; $panel.WrapContents = $false; $panel.AutoScroll = $true
$form.Controls.Add($panel)
function Label($text) { $c = New-Object Windows.Forms.Label; $c.Text=$text; $c.AutoSize=$true; $panel.Controls.Add($c) }
function Button($text,$action) { $c=New-Object Windows.Forms.Button; $c.Text=$text; $c.Width=420; $c.Height=34; $c.Add_Click($action); $panel.Controls.Add($c) }
function Field($text) { Label $text; $c=New-Object Windows.Forms.TextBox; $c.Width=760; $panel.Controls.Add($c); return $c }
Label 'Private owner dashboard | unite-a-gamer'
Button 'Projects, reviews, partnerships and consent' { & node (Join-Path $PSScriptRoot 'uag_private_desk.cjs') }
Label 'App filter'
$app=New-Object Windows.Forms.ComboBox; $app.DropDownStyle='DropDownList'; $app.Items.AddRange(@('uag','arc','gta')); $app.SelectedIndex=0; $panel.Controls.Add($app)
Label 'Platform filter (campaigns)'
$platform=New-Object Windows.Forms.ComboBox; $platform.DropDownStyle='DropDownList'; $platform.Items.AddRange(@('any','android','ios','web')); $platform.SelectedIndex=0; $panel.Controls.Add($platform)
$script:folder=$null
$stats=New-Object Windows.Forms.TextBox; $stats.Multiline=$true; $stats.ReadOnly=$true; $stats.ScrollBars='Vertical'; $stats.Width=760; $stats.Height=160
function ShowStats { if (!$script:folder) {return}; $s=Get-Content -Raw (Join-Path $script:folder 'EXPORT-SUMMARY.json') | ConvertFrom-Json; $stats.Text="Snapshot: $($s.snapshot)`r`nUnique verified: $($s.verifiedUnique)`r`n"; foreach($p in $s.apps.PSObject.Properties){$v=$p.Value; $stats.AppendText("$($p.Name): verified $($v.verifiedInterest), Play ready $($v.googlePlayReady), manual review $($v.manualReview)`r`n")}; $stats.AppendText("Selected app: $($app.Text)`r`n") }
Button 'Refresh verified registry and generate private CSVs' { try { $output=& (Join-Path $PSScriptRoot 'Export-UAGTesters.ps1') 6>&1 | Out-String; $m=[regex]::Match($output,'(?m)Private export: (.+)'); if(!$m.Success){throw 'Export did not report a completed private folder.'}; $script:folder=$m.Groups[1].Value.Trim(); ShowStats } catch { [Windows.Forms.MessageBox]::Show($_.Exception.Message) | Out-Null } }
$panel.Controls.Add($stats)
Button 'Open selected app verified list / Google Play exports' { if($script:folder){ $prefix=@{uag='UAG';arc='ARC-RAIDERS';gta='GTA-HUB'}[$app.Text]; $files=@(Get-ChildItem -LiteralPath $script:folder -Filter "$prefix-*.csv"); if($files.Count){ & explorer.exe "/select,$($files[0].FullName)" } else {[Windows.Forms.MessageBox]::Show('No eligible export for this app.') | Out-Null} } }
$campaign=Field 'Unique campaign ID (lowercase letters, digits, hyphens)'
$subject=Field 'Email subject'
$body=Field 'Path to plain text email body'
function RunCampaign([bool]$send) { try { $argsList=@('--app',$app.Text); if($platform.Text -ne 'any'){$argsList+=@('--platform',$platform.Text)}; if($send){ if([Windows.Forms.MessageBox]::Show('Send this campaign to currently eligible confirmed subscribers?','Confirm send','YesNo','Warning') -ne 'Yes'){return}; $argsList+=@('--campaign',$campaign.Text,'--subject',$subject.Text,'--body',$body.Text,'--send') }; $result=& node (Join-Path $PSScriptRoot '../functions/uag_beta_notify.js') @argsList 2>&1 | Out-String; $stats.Text=$result; if($LASTEXITCODE -ne 0){throw 'Campaign operation failed or requires review.'} } catch {[Windows.Forms.MessageBox]::Show($_.Exception.Message) | Out-Null} }
Button 'Preview campaign audience (no email sent)' { RunCampaign $false }
Button 'Send campaign (explicit confirmation required)' { RunCampaign $true }
Label 'Campaign sending requires Firebase ADC and UAG_BETA_RESEND_API_KEY in the local environment.'
[void]$form.ShowDialog()
