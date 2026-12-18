#!/usr/bin/env python3
"""Static server for the built web app plus a /save endpoint for the round-trip test."""
import http.server
import os
import socketserver
import sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8127
OUT = sys.argv[3] if len(sys.argv) > 3 else '/tmp/roundtrip-out.docx'


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        if self.path.startswith('/qalam-test.docx'):
            fixture = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures', 'qalam-test.docx')
            data = open(fixture, 'rb').read()
            self.send_response(200)
            self.send_header('content-type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
            self.send_header('content-length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        super().do_GET()

    def do_POST(self):
        if self.path.startswith('/save'):
            length = int(self.headers.get('content-length', 0))
            data = self.rfile.read(length)
            with open(OUT, 'wb') as fh:
                fh.write(data)
            print('saved', len(data), 'bytes to', OUT, flush=True)
            self.send_response(200)
            self.send_header('content-type', 'text/plain')
            self.end_headers()
            self.wfile.write(b'ok')
            return
        self.send_response(404)
        self.end_headers()

    def log_message(self, fmt, *args):
        pass


with socketserver.TCPServer(('127.0.0.1', PORT), Handler) as httpd:
    httpd.serve_forever()
