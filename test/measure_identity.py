#!/usr/bin/env python3
"""Measure what an untouched save actually preserves, for a Word-authored file."""
import os
import re
import socket
import subprocess
import sys
import time
import zipfile

ROOT = '/downloads/Warqly'
DIST = os.path.join(ROOT, 'web', 'dist')
FIXTURES = os.path.join(ROOT, 'test', 'fixtures')
OUT = os.path.join(ROOT, 'test', 'out')
os.makedirs(OUT, exist_ok=True)

with socket.socket() as sock:
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]

server = subprocess.Popen(
    [sys.executable, os.path.join(ROOT, 'test', 'upload_server.py'), DIST, str(port), '/tmp/x.docx'],
    cwd=DIST, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)
time.sleep(2.5)


def text_of(xml):
    return ''.join(re.findall(r'<w:t(?:\s[^>]*)?>([\s\S]*?)</w:t>', xml))


try:
    for name in ('ar-report-real.docx', 'mixed-rtl.docx', 'qalam-test.docx'):
        saved = os.path.join(OUT, name)
        if os.path.exists(saved):
            os.remove(saved)
        url = f'http://127.0.0.1:{port}/?open=fixtures/{name}&save={name}'
        subprocess.run(
            ['google-chrome', '--headless=new', '--no-sandbox', '--disable-gpu',
             '--virtual-time-budget=30000', '--dump-dom', url],
            capture_output=True, text=True, timeout=120,
        )
        original = os.path.join(FIXTURES, name)
        if not os.path.exists(saved):
            print(name, 'NOT WRITTEN')
            continue
        a_bytes = open(original, 'rb').read()
        b_bytes = open(saved, 'rb').read()
        with zipfile.ZipFile(original) as za, zipfile.ZipFile(saved) as zb:
            na, nb = set(za.namelist()), set(zb.namelist())
            doc_a = za.read('word/document.xml').decode('utf-8', 'ignore')
            doc_b = zb.read('word/document.xml').decode('utf-8', 'ignore')
            media_a = {n: za.read(n) for n in na if n.startswith('word/media/')}
            media_b = {n: zb.read(n) for n in nb if n.startswith('word/media/')}
        print(f'== {name}')
        print('   bytes identical:', a_bytes == b_bytes, len(a_bytes), len(b_bytes))
        print('   parts missing in saved:', sorted(na - nb)[:5])
        print('   parts added by us   :', sorted(nb - na)[:5])
        print('   text identical      :', text_of(doc_a) == text_of(doc_b))
        print('   media identical     :', media_a == media_b, len(media_a), len(media_b))
        print('   document.xml same   :', doc_a == doc_b)
finally:
    server.terminate()
