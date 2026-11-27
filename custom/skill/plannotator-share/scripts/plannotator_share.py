#!/usr/bin/env python3
"""Share a document for annotation in a Plannotator share portal, and read the answer back.

    plannotator_share.py export FILE... [--upload] [--title T] [--portal URL]   -> prints a link to open
    plannotator_share.py import LINK_OR_FILE_OR_-                 -> prints the annotations as text

Standard library only. Configuration (environment, or ~/.config/plannotator-share/config.json):
    PLANNOTATOR_SHARE_PORTAL      base URL of the portal (default https://share.plannotator.ai)
    PLANNOTATOR_SHARE_UPLOAD_CMD  command that uploads a file and prints its public URL on the
                                  last line of stdout. `{file}` is replaced by the file path and
                                  `{name}` by its base name; without `{file}` the path is appended.
    "expect_in_url" (config file only)  text the uploaded URL must contain, e.g. a folder that
                                  deletes files automatically; a warning is printed when it is missing.
Several files, or any PDF or image, make a bundle: each file is uploaded, then a small `bundle.json`
listing them is uploaded and the link points at it. The portal shows the files as tabs.
With an upload command, `export --upload` (or a file over --max-hash-bytes) publishes the document
there and prints `<portal>/<host>/<path>`; the portal fetches and shows it. Without one it prints a
self-contained `<portal>/#<payload>` link (small documents only).
"""
import argparse, base64, json, os, shlex, subprocess, sys, tempfile, urllib.parse, urllib.request, zlib

DEFAULT_PORTAL = "https://share.plannotator.ai"
MAX_HASH_BYTES = 6000  # longer hash links are truncated by many messengers


def config():
    cfg = {}
    path = os.path.expanduser("~/.config/plannotator-share/config.json")
    try:
        with open(path) as f:
            cfg = json.load(f)
    except (OSError, ValueError):
        pass
    return {
        "portal": os.environ.get("PLANNOTATOR_SHARE_PORTAL") or cfg.get("portal") or DEFAULT_PORTAL,
        "upload_cmd": os.environ.get("PLANNOTATOR_SHARE_UPLOAD_CMD") or cfg.get("upload_cmd") or "",
        "expect_in_url": cfg.get("expect_in_url") or "",
    }


def encode(payload):
    """Share payload -> URL fragment (deflate-raw + base64url), as Plannotator does."""
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    c = zlib.compressobj(9, zlib.DEFLATED, -15)
    return base64.urlsafe_b64encode(c.compress(raw) + c.flush()).decode().rstrip("=")


def decode(fragment):
    fragment = fragment.split("?")[0]
    fragment += "=" * (-len(fragment) % 4)
    return json.loads(zlib.decompress(base64.urlsafe_b64decode(fragment), -15))


def portal_source_link(portal, url):
    """`https://host/path?q` -> `<portal>/host/path?q`."""
    u = urllib.parse.urlsplit(url)
    if u.scheme not in ("http", "https"):
        raise ValueError("upload command must print an http(s) URL, got: %r" % url)
    prefix = "" if u.scheme == "https" else u.scheme + "://"
    return "%s/%s%s%s%s" % (portal.rstrip("/"), prefix, u.netloc, u.path, "?" + u.query if u.query else "")


def cors_problem(url, portal):
    """None when the portal's origin may read `url` from browser JS; else a short reason."""
    o = urllib.parse.urlsplit(portal)
    origin = "%s://%s" % (o.scheme, o.netloc)
    req = urllib.request.Request(url, method="HEAD", headers={"Origin": origin, "User-Agent": "plannotator-share/1"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            allow = r.headers.get("Access-Control-Allow-Origin")
    except Exception as e:  # unreachable or an error status
        return "could not check CORS (%s)" % e
    if allow in ("*", origin):
        return None
    return "the host sends no Access-Control-Allow-Origin for %s, so the portal cannot read it; allow GET from that origin in the bucket's CORS settings" % origin


TEXT_EXT = {".md", ".markdown", ".txt", ".html", ".htm", ".json", ".csv", ".log", ".rst", ".adoc"}


def build_upload_argv(cmd, path):
    parts = shlex.split(cmd)
    name = os.path.basename(path)
    if any("{file}" in p for p in parts):
        return [p.replace("{file}", path).replace("{name}", name) for p in parts]
    return [p.replace("{name}", name) for p in parts] + [path]


def upload_file(path, cfg):
    """Upload one file with the configured command; return its public URL."""
    out = subprocess.run(build_upload_argv(cfg["upload_cmd"], path), capture_output=True, text=True)
    if out.returncode != 0:
        raise SystemExit("upload of %s failed: %s" % (os.path.basename(path), (out.stderr or out.stdout).strip()[:300]))
    lines = [l for l in out.stdout.splitlines() if l.strip()]
    if not lines:
        raise SystemExit("upload command printed nothing for " + os.path.basename(path))
    url = lines[-1].strip()
    urllib.parse.urlsplit(url)  # shape check below in portal_source_link
    if cfg["expect_in_url"] and cfg["expect_in_url"] not in url:
        print("warning: %s is not under %r, so it may not be deleted automatically" % (url, cfg["expect_in_url"]), file=sys.stderr)
    return url


def make_bundle(urls_and_names, title):
    return {"bundle": 1, "title": title, "docs": [{"name": n, "url": u} for n, u in urls_and_names]}


def export(paths, upload, portal=None, max_hash_bytes=MAX_HASH_BYTES, title=None):
    if isinstance(paths, str):
        paths = [paths]
    cfg = config()
    portal = portal or cfg["portal"]
    only_text = all(os.path.splitext(p)[1].lower() in TEXT_EXT for p in paths)
    if len(paths) == 1 and only_text:
        with open(paths[0], encoding="utf-8") as f:
            text = f.read()
        link = "%s/#%s" % (portal.rstrip("/"), encode({"p": text, "a": []}))
        if not upload and len(link) <= max_hash_bytes:
            return link
    if not cfg["upload_cmd"]:
        raise SystemExit(
            "This needs an upload command (several files, a PDF or image, or a document too large for a link). "
            "Set PLANNOTATOR_SHARE_UPLOAD_CMD or ~/.config/plannotator-share/config.json."
        )
    if portal.rstrip("/") == DEFAULT_PORTAL:
        raise SystemExit(
            "Linking to uploaded files needs a portal that can open source URLs (the public "
            "share.plannotator.ai cannot). Set PLANNOTATOR_SHARE_PORTAL or \"portal\" in the config."
        )
    if len(paths) == 1 and only_text:
        url = upload_file(paths[0], cfg)
    else:
        docs = [(os.path.basename(p), upload_file(p, cfg)) for p in paths]
        bundle = make_bundle(docs, title or os.path.splitext(os.path.basename(paths[0]))[0])
        with tempfile.TemporaryDirectory() as d:
            bpath = os.path.join(d, "bundle.json")
            with open(bpath, "w", encoding="utf-8") as f:
                json.dump(bundle, f, ensure_ascii=False, indent=1)
            url = upload_file(bpath, cfg)
    problem = cors_problem(url, portal)
    if problem:
        print("warning: " + problem, file=sys.stderr)
    return portal_source_link(portal, url)


def _quote(text, limit=300):
    text = " ".join(text.split())
    return text if len(text) <= limit else text[:limit] + "..."


def render(payload):
    """Share payload -> the annotations as plain text for an agent."""
    out = []
    for a in payload.get("a", []):
        kind = a[0]
        if kind == "G":
            out.append("- Global comment: %s" % a[1])
        elif kind == "D":
            out.append('- Delete: "%s"' % _quote(a[1]))
        elif kind == "C":
            label = "Label" if len(a) > 5 and a[5] else "Comment"
            out.append('- %s on "%s": %s' % (label, _quote(a[1]), a[2]))
        else:
            out.append("- (unknown annotation %r)" % (a[0],))
    return "\n".join(out) if out else "(no annotations)"


def read_input(arg):
    if arg == "-":
        return sys.stdin.read().strip()
    if os.path.exists(arg):
        with open(arg, encoding="utf-8") as f:
            return f.read().strip()
    return arg.strip()


def import_answer(arg):
    """Share link, URL of a JSON payload, a payload file, or already-readable text -> text."""
    text = read_input(arg)
    if text.startswith(("http://", "https://")):
        frag = urllib.parse.urlsplit(text).fragment
        if frag and not frag.startswith("key="):
            return render(decode(frag))
        if urllib.parse.urlsplit(text).path.startswith("/p/"):
            raise SystemExit("Encrypted short link: open it in the portal and use Export > Annotations to copy the text.")
        with urllib.request.urlopen(urllib.request.Request(text, headers={"User-Agent": "plannotator-share/1"}), timeout=30) as r:
            text = r.read().decode("utf-8")
    if text.startswith("{"):
        try:
            data = json.loads(text)
            if isinstance(data, dict) and "a" in data:
                return render(data)
        except ValueError:
            pass
    try:  # a bare fragment
        if len(text) > 30 and all(c.isalnum() or c in "-_" for c in text):
            return render(decode(text))
    except Exception:
        pass
    return text  # the portal's Export > Annotations text needs no conversion


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("file", nargs="+")
    e.add_argument("--title", help="name of a bundle (several files); default: the first file's name")
    e.add_argument("--upload", action="store_true", help="publish with the upload command instead of a hash link")
    e.add_argument("--portal")
    e.add_argument("--max-hash-bytes", type=int, default=MAX_HASH_BYTES)
    i = sub.add_parser("import")
    i.add_argument("source", help="share link, URL, file, or - for stdin")
    args = ap.parse_args(argv)
    if args.cmd == "export":
        print(export(args.file, args.upload, args.portal, args.max_hash_bytes, args.title))
    else:
        print(import_answer(args.source))


if __name__ == "__main__":
    main()
