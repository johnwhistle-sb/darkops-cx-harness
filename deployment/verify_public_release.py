"""Check a tagged public release against the Worker asset table and public HTTP responses."""

import argparse
from collections import Counter
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile


FILES = (
    "index.html", "fallback_index.js", "assets/desk.css", "assets/desk.js",
    "assets/i18n.js", "assets/demo-data.js", "assets/demo.js", "release.json",
)
MAX_BYTES = 16 * 1024 * 1024


class PageShell(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.scripts = set()

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if fields.get("id"):
            self.ids.add(fields["id"])
        if tag == "script" and fields.get("src"):
            self.scripts.add(fields["src"])


def check_html(expected, response):
    shell = PageShell()
    shell.feed(response.decode("utf-8"))
    shell.close()
    if "main" not in shell.ids or "caseText" not in shell.ids or "assets/desk.js" not in shell.scripts:
        raise ValueError("Public HTML lacks the application shell or its script reference.")
    if expected == response:
        return "byte_identical"
    # Attribute a transformation only when every original byte is still in order and
    # the extra material is a single platform-script element at the known insertion point.
    head, closing, tail = expected.rpartition(b"</body>")
    suffix = closing + tail
    if closing and response.startswith(head) and response.endswith(suffix):
        insertion = response[len(head):-len(suffix)].strip()
        if (re.fullmatch(rb"<script\b[^>]*>(?:(?!</script\s*>).)*</script\s*>", insertion, re.I | re.S)
                and b"/cdn-cgi/challenge-platform/scripts/jsd/main.js" in insertion):
            return "cdn_script_before_body_close"
    raise ValueError("Public HTML differs outside the recognized CDN transformation; inspect before release.")


def http_get(origin, resource):
    request = Request(f"{origin}/final/{resource}", headers={
        "Accept-Encoding": "identity", "Cache-Control": "no-cache", "User-Agent": "DarkOps-Release-Verify/1.1",
    })
    with urlopen(request, timeout=30) as response:
        if response.status != 200 or urlsplit(response.geturl()).netloc != urlsplit(origin).netloc:
            raise ValueError(f"Unexpected HTTP origin or status for {resource or '/final/'}.")
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError(f"Response too large: {resource or '/final/'}")
        return raw


def verify(archive, version, commit, origin, fetch=http_get):
    parsed = urlsplit(origin)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.path not in ("","/") or parsed.query or parsed.fragment:
        raise ValueError("Use the public HTTPS origin without a path or credentials.")
    if not re.fullmatch(r"v\d+\.\d+\.\d+(?:-[\w.-]+)?", version) or not re.fullmatch(r"(?:[0-9a-f]{40}|[0-9a-f]{64})",commit):
        raise ValueError("An exact release version and full lowercase Git commit SHA are required.")
    if archive.name != f"darkops-cx-{version}-public.zip":
        raise ValueError("The selected archive filename does not match the public release version.")
    with ZipFile(archive) as bundle:
        if Counter(bundle.namelist()) != Counter(FILES) or sum(item.file_size for item in bundle.infolist()) > MAX_BYTES:
            raise ValueError("Unexpected public archive entries or size.")
        sources = {name:bundle.read(name) for name in FILES}
    identity = {"version": version, "commit": commit}
    if json.loads(sources["release.json"]) != identity:
        raise ValueError("ZIP release.json does not match the expected tag and commit.")
    origin = origin.rstrip("/")
    integrity = json.loads(fetch(origin,"integrity.json"))
    digests = {name:hashlib.sha256(content).hexdigest() for name,content in sources.items()}
    if integrity != {**identity,"algorithm":"sha256","files":digests}:
        raise ValueError("Worker build digest table does not match the tagged ZIP's eight original files.")
    for name in FILES:
        if name != "index.html" and fetch(origin,name) != sources[name]:
            raise ValueError(f"Public HTTP bytes differ from release file: {name}")
    html = check_html(sources["index.html"],fetch(origin,""))
    return {**identity,"origin_files_matched":8,"non_html_http_files_matched":7,
            "html_http":html,"html_shell":"present","interactive_flow":"separate_browser_check"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive",required=True,type=Path)
    parser.add_argument("--version",required=True)
    parser.add_argument("--commit",required=True)
    parser.add_argument("--origin",required=True)
    args=parser.parse_args()
    try:
        result=verify(args.archive,args.version,args.commit,args.origin)
    except (OSError,ValueError,BadZipFile) as exc:
        parser.exit(1,f"Release verification failed: {exc}\n")
    print(json.dumps(result,sort_keys=True))
