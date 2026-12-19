#!/bin/bash
cd "$(dirname "$0")/.."
pkill -f upload_server
PORT=$(python3 -c "import socket;s=socket.socket();s.bind(('127.0.0.1',0));print(s.getsockname()[1]);s.close()")
python3 test/upload_server.py web/dist $PORT /tmp/x.docx >/tmp/srv.log 2>&1 &
sleep 2.5

echo "--- pane on seven-headings.docx"
google-chrome --headless=new --no-sandbox --disable-gpu --virtual-time-budget=40000 --dump-dom \
  "http://127.0.0.1:$PORT/?open=fixtures/seven-headings.docx&autotest=outline" 2>/dev/null > /tmp/seven-pane.html
python3 - <<'PY'
import html, re
s = open('/tmp/seven-pane.html', encoding='utf-8', errors='replace').read()
m = re.search(r'data-outline="(.*?)"\s', s, re.S)
if m:
    d = html.unescape(m.group(1))
    print(d)
else:
    print('no data-outline')
PY

echo "--- contents on seven-headings.docx"
rm -f test/out/toc-out.docx
google-chrome --headless=new --no-sandbox --disable-gpu --virtual-time-budget=40000 --dump-dom \
  "http://127.0.0.1:$PORT/?open=fixtures/seven-headings.docx&autotest=toc" 2>/dev/null > /tmp/seven-toc.html
python3 - <<'PY'
import html, re, zipfile, os
s = open('/tmp/seven-toc.html', encoding='utf-8', errors='replace').read()
m = re.search(r'data-toc="(.*?)"\s', s, re.S)
print('hook:', html.unescape(m.group(1)) if m else 'no data-toc')
path = '/downloads/Warqly/test/out/toc-out.docx'
if os.path.exists(path):
    x = zipfile.ZipFile(path).read('word/document.xml').decode('utf-8')
    rows = []
    for block in re.findall(r'<w:p\b[\s\S]*?</w:p>', x):
        if 'PAGEREF' in block:
            rows.append(''.join(re.findall(r'<w:t(?:\s[^>]*)?>([^<]*)</w:t>', block)))
    print('toc rows:', rows)
else:
    print('no saved file')
PY
pkill -f upload_server
