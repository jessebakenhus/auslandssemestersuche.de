"""AWS Lambda hinter einer Function URL. `python lambda_app.py` startet dasselbe lokal auf Port 3220.

POST /       {"uni", "modul": {"name", "inhalt"}} -> passende Kurse
POST /fokus  {"text"} -> Ziele, die der Freitext nennt
"""
import base64
import json
from functools import cache

MAX_BYTES = 10_000


@cache
def abgleich():
    from abgleich import Abgleich

    return Abgleich()


def antwort(status, daten):
    return {"statusCode": status, "headers": {"content-type": "application/json"}, "body": json.dumps(daten, ensure_ascii=False)}


def handler(event, context=None, lade=abgleich):
    if event["requestContext"]["http"]["method"] != "POST":
        return antwort(405, {"fehler": "Nur POST."})
    roh = event.get("body") or ""
    try:
        roh = base64.b64decode(roh) if event.get("isBase64Encoded") else roh.encode()
        if len(roh) > MAX_BYTES:
            return antwort(413, {"fehler": "Die Anfrage ist zu groß."})
        body = json.loads(roh)
        if event.get("rawPath") == "/fokus":
            text = body["text"]
            if not isinstance(text, str) or not text.strip():
                raise ValueError
            return antwort(200, {"ziele": lade().ziele(text[:1000])})
        uni, name, inhalt = body["uni"], body["modul"]["name"], body["modul"].get("inhalt") or ""
        if not all(isinstance(t, str) for t in (uni, name, inhalt)) or not name.strip():
            raise ValueError
    except (ValueError, KeyError, TypeError, AttributeError):
        return antwort(400, {"fehler": "Ungültige Anfrage."})
    dienst = lade()
    if uni not in dienst.kurse:
        return antwort(404, {"fehler": "Für diese Hochschule gibt es noch keine Kursdaten."})
    # Modultexte und Freitexte werden nicht protokolliert.
    kurse = dienst.vorschlaege(uni, {"name": name[:200], "inhalt": inhalt[:300]})
    return antwort(200, {"kurse": [{k: kurs[k] for k in ("code", "titel", "url", "punkte")} for kurs in kurse]})


# Auf Lambda beim Start laden, nicht erst bei der ersten Anfrage.
if __name__ == "lambda_app":
    import os

    if os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        abgleich()

if __name__ == "__main__":
    from http.server import BaseHTTPRequestHandler, HTTPServer

    class Lokal(BaseHTTPRequestHandler):
        def sende(self, status, body=b""):
            self.send_response(status)
            for name, wert in {"access-control-allow-origin": "http://localhost:3210", "access-control-allow-headers": "content-type", "content-type": "application/json"}.items():
                self.send_header(name, wert)
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self):
            self.sende(204)

        def do_POST(self):
            body = self.rfile.read(min(int(self.headers.get("content-length", 0)), MAX_BYTES + 1)).decode("utf-8", "replace")
            r = handler({"requestContext": {"http": {"method": "POST"}}, "rawPath": self.path, "body": body})
            self.sende(r["statusCode"], r["body"].encode())

    abgleich()
    print("Bereit auf http://localhost:3220", flush=True)
    HTTPServer(("127.0.0.1", 3220), Lokal).serve_forever()
