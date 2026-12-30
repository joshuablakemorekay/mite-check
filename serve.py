"""Runs the app on this computer with the same security headers as the real site: python serve.py"""
import sys, pathlib
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
ROOT = pathlib.Path(__file__).parent
HEADERS = [l.strip().split(": ", 1) for l in (ROOT/"_headers").read_text().splitlines() if l.startswith("  ")]
class H(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT), **k)
    def end_headers(self):
        for k, v in HEADERS: self.send_header(k, v)
        self.send_header("Cache-Control", "no-cache"); super().end_headers()
    def log_message(self, *a): pass
if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
    print(f"Open http://localhost:{port}"); ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
