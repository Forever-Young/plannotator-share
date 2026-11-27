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

    def test_export_small_and_upload(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "doc.md"); open(f, "w").write("# Doc")
            link = ps.export(f, False, "https://p.example")
            self.assertTrue(link.startswith("https://p.example/#"))
            self.assertEqual(ps.decode(link.split("#", 1)[1])["p"], "# Doc")
            up = os.path.join(d, "up.sh"); open(up, "w").write("#!/bin/sh\necho noise\necho https://files.example.com/x/$(basename $1)\n"); os.chmod(up, 0o755)
            os.environ["PLANNOTATOR_SHARE_UPLOAD_CMD"] = up
            try:
                with self.assertRaises(SystemExit):  # the public portal cannot open source URLs
                    ps.export(f, True, ps.DEFAULT_PORTAL)
                ps.cors_problem = lambda url, portal: None
                self.assertEqual(ps.export(f, True, "https://p.example"), "https://p.example/files.example.com/x/doc.md")
            finally:
                del os.environ["PLANNOTATOR_SHARE_UPLOAD_CMD"]


if __name__ == "__main__":
    unittest.main()
