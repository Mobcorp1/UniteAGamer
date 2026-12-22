param([switch]$CertifiedCmpPublished,[switch]$EnableReviewCode)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
if (!$CertifiedCmpPublished -or !$EnableReviewCode) { throw 'Publish Google certified CMP in AdSense Privacy & messaging first, then explicitly supply both switches.' }
$web=Join-Path $root 'web'
$tag='<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2994575443987525" crossorigin="anonymous"></script>'
$utf8=New-Object System.Text.UTF8Encoding($false)
$files=@(Get-ChildItem (Join-Path $web 'guides'),(Join-Path $web 'tools') -Filter index.html -Recurse -File | Where-Object {$_.Directory.Name -notin @('guides','tools')})
foreach($f in $files){$s=[IO.File]::ReadAllText($f.FullName); if($s -notmatch '</head>'){throw "Missing head: $f"}; if($s.Contains('adsbygoogle.js') -and !$s.Contains($tag)){throw "Unexpected ad code: $f"}}
$backup=Join-Path (Split-Path $root -Parent) ('UAG-Ads-Backup-'+[guid]::NewGuid()); New-Item -ItemType Directory $backup | Out-Null
foreach($f in $files){$rel=$f.FullName.Substring($web.Length+1); $dest=Join-Path $backup $rel; New-Item -ItemType Directory (Split-Path $dest) -Force | Out-Null; Copy-Item $f.FullName $dest; $s=[IO.File]::ReadAllText($f.FullName); if(!$s.Contains($tag)){[IO.File]::WriteAllText($f.FullName,$s.Replace('</head>',"$tag`n</head>"),$utf8)}}
Write-Host "Review code staged locally. Backup: $backup. No deployment."
