import os, sys, tempfile, unittest, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import plannotator_share as ps


class Roundtrip(unittest.TestCase):
    def test_encode_decode(self):
        p = {"p": "# Hi\nÜmlaut", "a": [["G", "note", None]]}
        self.assertEqual(ps.decode(ps.encode(p)), p)

    def test_render_all_kinds(self):
        text = ps.render({"a": [["G", "overall", None], ["D", "cut this", None], ["C", "word", "why?", None]]})
        self.assertIn("Global comment: overall", text)
        self.assertIn('Delete: "cut this"', text)
        self.assertIn('Comment on "word": why?', text)

    def test_source_link(self):
        self.assertEqual(ps.portal_source_link("https://p.example", "https://f.example.com/a/b.md?x=1"), "https://p.example/f.example.com/a/b.md?x=1")
        self.assertEqual(ps.portal_source_link("https://p.example/", "http://localhost:8/a.md"), "https://p.example/http://localhost:8/a.md")
        with self.assertRaises(ValueError):
            ps.portal_source_link("https://p.example", "ftp://x/y")

    def test_import_link_and_plain_text(self):
        frag = ps.encode({"p": "doc", "a": [["G", "ok", None]]})
        self.assertIn("Global comment: ok", ps.import_answer("https://p.example/#" + frag))
        self.assertIn("Global comment: ok", ps.import_answer(frag))
        self.assertEqual(ps.import_answer("some copied annotation text"), "some copied annotation text")

    def test_import_link_with_query_string(self):
        frag = ps.encode({"p": "doc", "a": [["G", "ok", None]]})
        self.assertIn("Global comment: ok", ps.import_answer("https://p.example/repo/?utm=1#" + frag + "?cb=1"))

    def test_upload_command_placeholders(self):
        self.assertEqual(ps.build_upload_argv('up -c "R 2" --name "tmp/{name}" {file} --wait', "/a/b.md"), ["up", "-c", "R 2", "--name", "tmp/b.md", "/a/b.md", "--wait"])
        self.assertEqual(ps.build_upload_argv("up", "/a/b.md"), ["up", "/a/b.md"])

    def test_bundle_export(self):
        with tempfile.TemporaryDirectory() as d:
            a = os.path.join(d, "spec.md"); open(a, "w").write("# Spec")
            b = os.path.join(d, "deck.pdf"); open(b, "wb").write(b"%PDF-1.4")
            log = os.path.join(d, "uploaded.log")
            up = os.path.join(d, "up.sh")
            open(up, "w").write('#!/bin/sh\ncp "$1" "%s/$(basename $1).copy"\necho https://files.example.com/tmp/$(basename $1)\n' % d)
            os.chmod(up, 0o755)
            os.environ["PLANNOTATOR_SHARE_UPLOAD_CMD"] = up
            ps.cors_problem = lambda url, portal: None
            try:
                link = ps.export([a, b], False, "https://p.example", title="Pack")
                self.assertEqual(link, "https://p.example/files.example.com/tmp/bundle.json")
                bundle = json.load(open(os.path.join(d, "bundle.json.copy")))
                self.assertEqual(bundle["title"], "Pack")
                self.assertEqual([x["name"] for x in bundle["docs"]], ["spec.md", "deck.pdf"])
                self.assertEqual(bundle["docs"][1]["url"], "https://files.example.com/tmp/deck.pdf")
                # a single PDF is also a bundle (the portal shows it read-only)
                self.assertTrue(ps.export([b], False, "https://p.example").endswith("/bundle.json"))
            finally:
                del os.environ["PLANNOTATOR_SHARE_UPLOAD_CMD"]

    def test_export_small_and_upload(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "doc.md"); open(f, "w").write("# Doc")
            link = ps.export([f], False, "https://p.example")
            self.assertTrue(link.startswith("https://p.example/#"))
            self.assertEqual(ps.decode(link.split("#", 1)[1])["p"], "# Doc")
            up = os.path.join(d, "up.sh"); open(up, "w").write("#!/bin/sh\necho noise\necho https://files.example.com/x/$(basename $1)\n"); os.chmod(up, 0o755)
            os.environ["PLANNOTATOR_SHARE_UPLOAD_CMD"] = up
            try:
                with self.assertRaises(SystemExit):  # the public portal cannot open source URLs
                    ps.export([f], True, ps.DEFAULT_PORTAL)
                ps.cors_problem = lambda url, portal: None
                self.assertEqual(ps.export([f], True, "https://p.example"), "https://p.example/files.example.com/x/doc.md")
            finally:
                del os.environ["PLANNOTATOR_SHARE_UPLOAD_CMD"]


if __name__ == "__main__":
    unittest.main()
