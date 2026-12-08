import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile


spec = importlib.util.spec_from_file_location(
    "verify_public_release", Path(__file__).resolve().parents[1]/"deployment/verify_public_release.py")
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class PublishedSource(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.archive = Path(folder.name)/"darkops-cx-v1.1.1-public.zip"
        self.identity = {"version":"v1.1.1","commit":"b"*40}
        files = {name:(name+"\n").encode() for name in checker.FILES}
        files["release.json"] = json.dumps(self.identity).encode()
        files["index.html"] = (b"<html><body><main id='main'><textarea id='caseText'></textarea></main>"
                               b"<script src='assets/desk.js'></script></body></html>\r\n")
        with ZipFile(self.archive,"w") as bundle:
            for name, value in files.items():
                bundle.writestr(name,value)
        self.responses = dict(files)
        self.responses[""] = files["index.html"]
        self.manifest = {**self.identity,"algorithm":"sha256","files":{
            name:hashlib.sha256(value).hexdigest() for name,value in files.items()}}
        self.responses["integrity.json"] = json.dumps(self.manifest).encode()

    def run_verification(self):
        return checker.verify(self.archive,**self.identity,origin="https://site.example",fetch=lambda _,name:self.responses[name])

    def test_original_and_recognized_html_transformation_report_separately(self):
        result = self.run_verification()
        self.assertEqual(result["html_http"],"byte_identical")
        block = b"<script src='/cdn-cgi/challenge-platform/scripts/jsd/main.js'></script>"
        self.responses[""] = self.responses[""].replace(b"</body>",block+b"</body>")
        result = self.run_verification()
        self.assertEqual((result["origin_files_matched"],result["non_html_http_files_matched"]),(8,7))
        self.assertEqual(result["html_http"],"cdn_script_before_body_close")
        self.assertEqual(result["interactive_flow"],"separate_browser_check")

    def test_wrong_build_hash_and_unknown_extra_entry_fail(self):
        for key in ("index.html","unexpected.txt"):
            with self.subTest(key=key):
                changed={**self.manifest,"files":{**self.manifest["files"],key:"0"*64}}
                self.responses["integrity.json"] = json.dumps(changed).encode()
                with self.assertRaisesRegex(ValueError,"digest table"):
                    self.run_verification()

    def test_changed_wire_asset_or_unexpected_html_fails(self):
        self.responses["assets/demo.js"]+=b"\n"
        with self.assertRaisesRegex(ValueError,"assets/demo.js"):
            self.run_verification()
        self.responses["assets/demo.js"]=self.responses["assets/demo.js"][:-1]
        self.responses[""]=self.responses[""].replace(b"</body>",b"<p>Out-of-version markup</p></body>")
        with self.assertRaisesRegex(ValueError,"Public HTML differs"):
            self.run_verification()
