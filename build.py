from pathlib import Path

root = Path(__file__).resolve().parent
source = root / 'src'
template = (source / 'template.html').read_text(encoding='utf-8')
replacements = {
    '/* APP_CSS */': (source / 'style.css').read_text(encoding='utf-8'),
    '/* APP_JS */': (source / 'app.js').read_text(encoding='utf-8'),
    '/* APP_DATA */': (source / 'bank.json').read_text(encoding='utf-8').replace('<', '\\u003c'),
}
for marker, value in replacements.items():
    if template.count(marker) != 1:
        raise ValueError(f'Expected exactly one template marker {marker}')
    template = template.replace(marker, value)

(root / 'index.html').write_text(template, encoding='utf-8')
