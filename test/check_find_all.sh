#!/bin/bash
cd "$(dirname "$0")/.."
pkill -f upload_server
PORT=$(python3 -c "import socket;s=socket.socket();s.bind(('127.0.0.1',0));print(s.getsockname()[1]);s.close()")
python3 test/upload_server.py web/dist $PORT /tmp/y.docx >/tmp/srv2.log 2>&1 &
sleep 2.5
google-chrome --headless=new --no-sandbox --disable-gpu --virtual-time-budget=45000 --dump-dom \
  "http://127.0.0.1:$PORT/?open=fixtures/long-heading.docx&autotest=findall" 2>/dev/null > /tmp/findall.html
python3 - <<'PY'
import html, re
s = open('/tmp/findall.html', encoding='utf-8', errors='replace').read()
m = re.search(r'data-findall="(.*?)"', s, re.S)
print('findall:', html.unescape(m.group(1))[:600] if m else 'MISSING')
m2 = re.search(r'data-findalltest="(.*?)"', s, re.S)
print('test:', html.unescape(m2.group(1))[:900] if m2 else 'MISSING')
PY
