#!/usr/bin/env python3
"""Local-only SS_Max prototype server; requires only Python standard library."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript",
                      ".webmanifest": "application/manifest+json"}
os.chdir(Path(__file__).resolve().parent)
with ThreadingHTTPServer(("127.0.0.1", 8785), Handler) as server:
    print("SS_Max v1.0 RC3a: open http://127.0.0.1:8785/ in Safari", flush=True)
    server.serve_forever()
