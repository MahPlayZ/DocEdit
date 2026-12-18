#!/usr/bin/env python3
"""The two checks the re-audit asked for, run against the built page.

1. identity: a document that is opened and saved with no edits comes back byte for byte.
2. early edit: an edit made the moment the editor exists still marks the document dirty.

Run from the repository root after `npm run build` in web/.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "web", "dist")
FIXTURES = os.path.join(ROOT, "test", "fixtures")
OUT = os.path.join(ROOT, "test", "out")
def free_port():
    import socket

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


PORT = free_port()
CHROME = os.environ.get("CHROME", "google-chrome")


def run_page(query, budget_ms=25000, profile=None):
    url = f"http://127.0.0.1:{PORT}/?{query}"
    command = [
        CHROME,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        f"--virtual-time-budget={budget_ms}",
        "--dump-dom",
        url,
    ]
    if profile:
        command.insert(4, f"--user-data-dir={profile}")
    return subprocess.run(command, capture_output=True, text=True, timeout=120).stdout


def attribute(html, name):
    match = re.search(r'data-%s="([^"]*)"' % name, html)
    return match.group(1) if match else None


def main():
    os.makedirs(OUT, exist_ok=True)
    server = subprocess.Popen(
        [sys.executable, os.path.join(ROOT, "test", "upload_server.py"), DIST, str(PORT), "/tmp/x.docx"],
        cwd=DIST,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    failures = []
    try:
        time.sleep(2.5)

        # 1. identity
        saved = os.path.join(OUT, "identity.docx")
        if os.path.exists(saved):
            os.remove(saved)
        run_page("open=fixtures/mixed-rtl.docx&save=identity.docx")
        original = os.path.join(FIXTURES, "mixed-rtl.docx")
        if not os.path.exists(saved):
            failures.append("identity: the page never wrote a file")
        else:
            with open(original, "rb") as a, open(saved, "rb") as b:
                same = a.read() == b.read()
            print(("PASS " if same else "FAIL ") + "an untouched document is saved back byte for byte")
            if not same:
                failures.append("identity: the saved file differs from the original")

        # 2. an edit made the moment the editor exists
        profile = tempfile.mkdtemp(prefix="warqly-early-")
        try:
            html = run_page("open=fixtures/mixed-rtl.docx&autotest=earlyedit", profile=profile)
        finally:
            shutil.rmtree(profile, ignore_errors=True)
        raw = attribute(html, "earlyedit")
        result = json.loads(raw.replace("&quot;", '"')) if raw else None
        if not result:
            failures.append("early edit: the page never reported")
            print("FAIL an edit made immediately still marks the document dirty")
        else:
            dirty = result.get("dirty") or []
            ok = bool(dirty) and dirty[0] is True
            print(("PASS " if ok else "FAIL ") + f"an edit made immediately marks the document dirty ({result})")
            if not ok:
                failures.append("early edit: the document stayed clean")
        # 3. the edit survives repeated saves
        multi = os.path.join(OUT, "multi.docx")
        if os.path.exists(multi):
            os.remove(multi)
        profile = tempfile.mkdtemp(prefix="warqly-multi-")
        try:
            html = run_page("open=fixtures/mixed-rtl.docx&autotest=doublesave", budget_ms=40000, profile=profile)
        finally:
            shutil.rmtree(profile, ignore_errors=True)
        raw = attribute(html, "doublesave")
        result = json.loads(raw.replace("&quot;", '"')) if raw else None
        keeps = False
        if os.path.exists(multi):
            with zipfile.ZipFile(multi) as archive:
                keeps = "SURVIVES THREE SAVES" in archive.read("word/document.xml").decode("utf-8", "ignore")
        print(("PASS " if keeps else "FAIL ") + f"an edit survives three saves in a row ({result})")
        if not keeps:
            failures.append("repeated saves: the file no longer holds the edit")

        # 4. a save leaves the tab clean and leaves no recovery copy behind
        clean = bool(result and result.get("dirtyAfterSave") and not any(result["dirtyAfterSave"]))
        no_shadow = bool(result and result.get("shadows") == 0)
        print(("PASS " if clean else "FAIL ") + "a save leaves the document clean")
        print(("PASS " if no_shadow else "FAIL ") + "a saved document writes no recovery copy")
        if not clean:
            failures.append("clean after save: the tab stayed dirty")
        if not no_shadow:
            failures.append("recovery after save: a shadow copy appeared for an unedited document")
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()

    if failures:
        print(f"{len(failures)} check(s) failed")
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
