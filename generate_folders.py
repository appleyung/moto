import json, pathlib

exts = {'.svg', '.png', '.webp', '.jpg', '.jpeg', '.ico'}
res = []
root_dir = pathlib.Path('.')

for d in sorted([p for p in root_dir.iterdir() if p.is_dir() and not p.name.startswith('.')]):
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

pathlib.Path('folders.js').write_text(
    'window.SERVER_DATA = ' + json.dumps(res, ensure_ascii=False, separators=(',', ':')) + ';',
    encoding='utf-8'
)
print(f'✅ 掃描完成，共 {len(res)} 個資料夾')