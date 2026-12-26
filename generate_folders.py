import json, pathlib

exts = {'.svg', '.png', '.webp', '.jpg', '.jpeg', '.ico'}
res = []
root_dir = pathlib.Path('.')
ignore_dirs = {'assets', 'icons'}  # 排除純放資源嘅資料夾，唔當佢哋係網頁項目

for d in sorted([p for p in root_dir.iterdir() if p.is_dir() and not p.name.startswith('.') and p.name not in ignore_dirs]):
    candidates = []
    for f in d.iterdir():
        if f.is_file() and f.suffix.lower() in exts:
            candidates.append({
                'rel': f.name,
                'isSvg': f.suffix.lower() == '.svg',
                'size': f.stat().st_size
            })
    for sub in ('icons', 'icon', 'img', 'images'):
        sp = d / sub
        if sp.is_dir():
            for f in sp.iterdir():
                if f.is_file() and f.suffix.lower() in exts:
                    candidates.append({
                        'rel': f'{sub}/{f.name}',
                        'isSvg': f.suffix.lower() == '.svg',
                        'size': f.stat().st_size
                    })

    best = sorted(candidates, key=lambda x: (x['isSvg'], x['size']), reverse=True)
    icon = best[0]['rel'] if best else ''

    htmls = sorted(
        [f for f in d.iterdir() if f.is_file() and f.suffix.lower() == '.html'],
        key=lambda x: (x.name.lower() == 'index.html', x.name),
        reverse=True
    )
    entry = htmls[0].name if htmls else 'index.html'

    res.append({'name': d.name, 'icon': icon, 'entry': entry})

# 同時掃描 icons/ 同 assets/icons/ 內所有圖案檔
assets_icons = []
for rel_dir in ('icons', 'assets/icons'):
    icons_dir = root_dir / rel_dir
    if icons_dir.is_dir():
        for f in sorted(icons_dir.iterdir()):
            if f.is_file() and f.suffix.lower() in exts:
                assets_icons.append(f'{rel_dir}/{f.name}')

output_js = (
    'window.SERVER_DATA = ' + json.dumps(res, ensure_ascii=False, separators=(',', ':')) + ';\n'
    'window.ASSETS_ICONS = ' + json.dumps(assets_icons, ensure_ascii=False, separators=(',', ':')) + ';'
)

pathlib.Path('folders.js').write_text(output_js, encoding='utf-8')
print(f'✅ 掃描完成，共 {len(res)} 個資料夾，{len(assets_icons)} 個圖案')
