#!/usr/bin/env python3
"""Compare each original fixture with what DocEdit saved, feature by feature."""
import json
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, 'fixtures')
OUT = os.path.join(HERE, 'out')

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'

FEATURES = {
    'numbering (numPr)': lambda xml: len(re.findall(r'<w:numPr>', xml)),
    'list levels (ilvl)': lambda xml: sorted(set(re.findall(r'<w:ilvl w:val="(\d+)"', xml))),
    'tables (tbl)': lambda xml: len(re.findall(r'<w:tbl>', xml)),
    'merged cells (gridSpan)': lambda xml: len(re.findall(r'<w:gridSpan', xml)),
    'vertical merge (vMerge)': lambda xml: len(re.findall(r'<w:vMerge', xml)),
    'text boxes (txbxContent)': lambda xml: len(re.findall(r'<w:txbxContent>', xml)),
    'footnote refs': lambda xml: len(re.findall(r'<w:footnoteReference', xml)),
    'rtl paragraphs (bidi)': lambda xml: len(re.findall(r'<w:bidi/>', xml)),
    'rtl runs': lambda xml: len(re.findall(r'<w:rtl/>', xml)),
    'images (drawing)': lambda xml: len(re.findall(r'<w:drawing>', xml)),
    'bold runs': lambda xml: len(re.findall(r'<w:b/>', xml)),
}


def read_docx(path):
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        parts = {name: zf.read(name) for name in names}
    return names, parts


def text_of(parts):
    xml = parts.get('word/document.xml', b'').decode('utf-8', 'ignore')
    return ''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', xml))


def has_part(names, prefix):
    return [n for n in names if n.startswith(prefix)]


def compare(name):
    src = os.path.join(FIX, f'{name}.docx')
    dst = os.path.join(OUT, f'out-{name}.docx')
    if not os.path.exists(dst):
        return {'fixture': name, 'error': 'not saved'}
    s_names, s_parts = read_docx(src)
    d_names, d_parts = read_docx(dst)
    s_xml = s_parts['word/document.xml'].decode('utf-8', 'ignore')
    d_xml = d_parts['word/document.xml'].decode('utf-8', 'ignore')

    rows = {}
    for label, fn in FEATURES.items():
        before = fn(s_xml)
        after = fn(d_xml)
        if before or after:
            rows[label] = {'before': before, 'after': after, 'ok': before == after}

    parts = {}
    for prefix in ('word/header', 'word/footer', 'word/footnotes', 'word/numbering', 'word/media'):
        parts[prefix] = {
            'before': len(has_part(s_names, prefix)),
            'after': len(has_part(d_names, prefix)),
            'ok': len(has_part(s_names, prefix)) == len(has_part(d_names, prefix)),
        }

    s_text = text_of(s_parts)
    d_text = text_of(d_parts)
    return {
        'fixture': name,
        'text_same': s_text == d_text,
        'text_before_chars': len(s_text),
        'text_after_chars': len(d_text),
        'features': rows,
        'parts': parts,
        'size_before': os.path.getsize(src),
        'size_after': os.path.getsize(dst),
    }


def main():
    names = sys.argv[1:] or [
        'nested-lists', 'merged-cells', 'header-footer', 'textbox', 'footnote', 'mixed-rtl', 'long',
    ]
    report = []
    for name in names:
        result = compare(name)
        report.append(result)
        print(f"\n=== {name}")
        if 'error' in result:
            print('  ', result['error'])
            continue
        print(f"  text identical: {result['text_same']} "
              f"({result['text_before_chars']} -> {result['text_after_chars']} chars)")
        for label, row in result['features'].items():
            flag = 'ok  ' if row['ok'] else 'LOST'
            print(f"  {flag} {label}: {row['before']} -> {row['after']}")
        for label, row in result['parts'].items():
            if row['before'] or row['after']:
                flag = 'ok  ' if row['ok'] else 'LOST'
                print(f"  {flag} parts {label}: {row['before']} -> {row['after']}")
    with open(os.path.join(HERE, 'fidelity.json'), 'w', encoding='utf-8') as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    main()
