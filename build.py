from pathlib import Path

root = Path(__file__).resolve().parent
source = root / 'src'
template = (source / 'template.html').read_text(encoding='utf-8')
replacements = {
    '/* APP_CSS */': '\n'.join((source / name).read_text(encoding='utf-8') for name in ('style.css', 'mock.css')),
    '/* APP_JS */': '\n'.join((source / name).read_text(encoding='utf-8') for name in ('review.js', 'comprehensive.js', 'mock.js', 'app.js')),
    '/* APP_DATA */': (source / 'bank.json').read_text(encoding='utf-8').replace('<', '\\u003c'),
}
for marker, value in replacements.items():
    if template.count(marker) != 1:
        raise ValueError(f'Expected exactly one template marker {marker}')
    template = template.replace(marker, value)

(root / 'index.html').write_text(template, encoding='utf-8')
