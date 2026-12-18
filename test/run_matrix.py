#!/usr/bin/env python3
"""Drive the built UI in headless Chrome over the fixture set and report what happened."""
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DIST = os.path.join(ROOT, 'web', 'dist')
PORT = 8155
CHROME = 'google-chrome'

VALID = ['nested-lists', 'merged-cells', 'header-footer', 'textbox', 'footnote', 'mixed-rtl', 'long']
BROKEN = ['corrupt', 'not-a-docx', 'password']


def chrome_dom(url, budget=25000, extra=None):
    cmd = [
        CHROME,
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        f'--virtual-time-budget={budget}',
        '--dump-dom',
        url,
    ]
    if extra:
        cmd[1:1] = extra
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    return out.stdout


def notice_text(dom):
    match = re.search(r'class="qalam-notice[^"]*"[^>]*>\s*<span>(.*?)</span>', dom, re.S)
    if not match:
        return None
    text = re.sub(r'<[^>]+>', '', match.group(1))
    return text.strip()


def dataset(dom, key):
    match = re.search(r'data-' + key + r'="([^"]*)"', dom)
    if not match:
        return None
    return match.group(1).replace('&quot;', '"').replace('&amp;', '&')


def main():
    server = subprocess.Popen(
        [sys.executable, os.path.join(HERE, 'upload_server.py'), DIST, str(PORT), '/tmp/unused.docx'],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    ready = False
    for _ in range(40):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{PORT}/index.html', timeout=1) as resp:
                if resp.status == 200:
                    ready = True
                    break
        except Exception:
            time.sleep(0.25)
    if not ready:
        print('server did not come up', flush=True)
        server.terminate()
        return
    rows = []
    try:
        for name in VALID + BROKEN:
            url = f'http://127.0.0.1:{PORT}/?open=fixtures/{name}.docx&save=out-{name}.docx'
            started = time.time()
            dom = chrome_dom(url)
            elapsed = round(time.time() - started, 1)
            row = {
                'fixture': name,
                'seconds': elapsed,
                'readyMs': dataset(dom, 'ready-ms'),
                'save': dataset(dom, 'save-result'),
                'notice': dataset(dom, 'last-notice'),
            }
            rows.append(row)
            print(json.dumps(row, ensure_ascii=False), flush=True)
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()
    with open(os.path.join(HERE, 'matrix.json'), 'w', encoding='utf-8') as fh:
        json.dump(rows, fh, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    main()
