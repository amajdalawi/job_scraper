# Receives jobs and companies from the extension and keeps them in server/jobs.db.
# Needs only Python: python server/server.py
import json, sqlite3
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

DB = Path(__file__).with_name("jobs.db")
db = sqlite3.connect(DB)
db.execute("""CREATE TABLE IF NOT EXISTS records (
    key TEXT PRIMARY KEY, type TEXT, source TEXT, name TEXT, company TEXT,
    location TEXT, country TEXT, url TEXT, rev INTEGER, updated TEXT, data TEXT)""")

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        # Only this PC can connect (see 127.0.0.1 below). Requiring JSON stops other websites from posting here.
        if self.path != "/sync" or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            return self.reply(400)
        try:
            body = self.rfile.read(int(self.headers["Content-Length"]))
            rows = [(r["key"], r["type"], r["source"], r.get("title") or r.get("name"), r.get("companyName"),
                     r.get("location"), r.get("country"), r.get("url"), r["rev"], r["updatedAt"], json.dumps(r, ensure_ascii=False))
                    for r in json.loads(body)["records"]]
        except (KeyError, TypeError, ValueError):
            return self.reply(400)
        with db:
            db.executemany("""INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(key) DO UPDATE SET name=excluded.name, company=excluded.company, location=excluded.location,
                country=excluded.country, url=excluded.url, rev=excluded.rev, updated=excluded.updated, data=excluded.data
                WHERE excluded.updated >= records.updated""", rows)
        self.reply(200)

    def reply(self, status):
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

print(f"Saving to {DB}\nSync address: http://127.0.0.1:12385/sync\nPress Ctrl+C to stop.", flush=True)
HTTPServer(("127.0.0.1", 12385), Handler).serve_forever()
