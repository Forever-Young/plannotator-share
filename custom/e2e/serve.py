"""Tiny dev servers for the e2e check: the portal build with SPA fallback, and a CORS-enabled document host."""
import http.server, os, sys, threading, functools

DIST = sys.argv[1]; DOCS = sys.argv[2]
FALLBACK = sys.argv[3] if len(sys.argv) > 3 else '/index.html'  # e.g. /repo/index.html for a sub-path build

class Spa(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        path = self.translate_path(self.path.split('?')[0])
        if not os.path.isfile(path):
            self.path = FALLBACK
        super().do_GET()
    def log_message(self, *a): pass

class Docs(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*'); super().end_headers()
    def log_message(self, *a): pass

def run(handler, directory, port):
    h = functools.partial(handler, directory=directory)
    http.server.ThreadingHTTPServer(('127.0.0.1', port), h).serve_forever()

threading.Thread(target=run, args=(Docs, DOCS, 8791), daemon=True).start()
run(Spa, DIST, 8790)
