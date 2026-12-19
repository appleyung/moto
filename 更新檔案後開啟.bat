@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在掃描資料夾、最清晰 Icon 與 HTML 入口檔...

powershell -NoProfile -Command "$exts = @('.svg','.png','.webp','.jpg','.jpeg','.ico'); $res = @(Get-ChildItem -Directory | Where-Object { -not $_.Name.StartsWith('.') } | ForEach-Object { $root = $_.FullName; $candidates = @(); Get-ChildItem -Path $root -File | Where-Object { $exts -contains $_.Extension.ToLower() } | ForEach-Object { $candidates += [PSCustomObject]@{ rel = $_.Name; isSvg = ($_.Extension.ToLower() -eq '.svg'); size = $_.Length } }; foreach ($sub in @('icons','icon','img','images')) { $subPath = Join-Path $root $sub; if (Test-Path $subPath) { Get-ChildItem -Path $subPath -File | Where-Object { $exts -contains $_.Extension.ToLower() } | ForEach-Object { $candidates += [PSCustomObject]@{ rel = ($sub + '/' + $_.Name); isSvg = ($_.Extension.ToLower() -eq '.svg'); size = $_.Length } } } }; $best = $candidates | Sort-Object @{Expression={$_.isSvg};Descending=$true}, @{Expression={$_.size};Descending=$true} | Select-Object -First 1; $iconPath = if ($best) { $best.rel } else { '' }; $htmls = @(Get-ChildItem -Path $root -Filter '*.html' -File | Sort-Object @{Expression={$_.Name.ToLower() -eq 'index.html'};Descending=$true}, Name); $entry = if ($htmls.Count -gt 0) { $htmls[0].Name } else { 'index.html' }; [PSCustomObject]@{ name = $_.Name; icon = $iconPath; entry = $entry } }); if ($res.Count -eq 0) { $json = '[]' } else { $json = ConvertTo-Json $res -Depth 4 -Compress }; [System.IO.File]::WriteAllText((Join-Path $PWD 'folders.js'), 'window.SERVER_DATA = ' + $json + ';', [System.Text.UTF8Encoding]::new($false))"

echo ✅ 掃描完成！已自動配對所有資料夾的 HTML 入口檔
start "" "index.html"
