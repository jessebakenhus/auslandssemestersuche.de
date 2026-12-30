import json

from auswerten import kennzahlen
from lambda_app import handler
from sammeln import lies_kurse


def test_kennzahlen():
    ergebnisse = [(["a", "b"], ["b"]), (["a"], ["x"]), (["c"], ["c", "d"])]
    assert kennzahlen(ergebnisse) == {"treffer": 2 / 3, "mrr": 0.5}
    assert kennzahlen(ergebnisse, 1)["treffer"] == 1 / 3


def test_lies_kurse_drei_schreibweisen():
    seite = """
    <div class="courseblock"><h3><span><b>ECS 011</b></span> <span><b>— AI &amp; All</b></span> <span><b>(4 units)</b></span></h3>
      <p class="courseblockextra noindent"><em>Course Description:</em> Intro to AI. Prerequisite(s): ECS 001.</p></div>
    <div class="courseblock"><p class="courseblocktitle"><strong><span>COMP SCI/MATH 240</span> — DISCRETE MATHEMATICS</strong></p>
      <p class="courseblockcredits">3 credits.</p><p class="courseblockdesc">Logic and sets.</p><button>View details</button> Requisites: MATH 1</div>
    <div class="courseblock"><p class="courseblocktitle"><strong>CSC 221  Data Lab (Unit: 1)</strong></p>
      <p class="courseblockdesc"><p class="courseblockextra"> Prerequisite: <a>CSC 101</a> with C.<br/></p>Stacks and queues.</p></div>
    <div class="courseblock"><h3>ECS 017 — Alt (4 units)</h3>This version has ended; see below.</div>"""
    assert lies_kurse(seite, "u") == [
        {"code": "ECS 011", "titel": "AI & All", "text": "Intro to AI.", "url": "u"},
        {"code": "COMP SCI/MATH 240", "titel": "Discrete Mathematics", "text": "Logic and sets.", "url": "u"},
        {"code": "CSC 221", "titel": "Data Lab", "text": "Stacks and queues.", "url": "u"},
    ]


class Attrappe:
    kurse = {"UC Davis": []}

    def ziele(self, text):
        self.text = text
        return ["kosten"]

    def vorschlaege(self, uni, modul):
        self.modul = modul
        return [{"code": "ECS 1", "titel": "T", "text": "lang", "url": "u", "punkte": 1.5}]


def rufe(body, methode="POST", pfad="/"):
    dienst = Attrappe()
    r = handler({"requestContext": {"http": {"method": methode}}, "rawPath": pfad, "body": body if isinstance(body, str) else json.dumps(body)}, lade=lambda: dienst)
    return r["statusCode"], json.loads(r["body"]), dienst


def test_handler():
    gut = {"uni": "UC Davis", "modul": {"name": "Mathe", "inhalt": "x" * 900}}
    status, daten, dienst = rufe(gut)
    assert (status, daten) == (200, {"kurse": [{"code": "ECS 1", "titel": "T", "url": "u", "punkte": 1.5}]})
    assert len(dienst.modul["inhalt"]) == 300
    assert rufe(gut, "GET")[0] == 405
    assert rufe({**gut, "uni": "Unbekannt"})[0] == 404
    assert rufe("x" * 10_001)[0] == 413
    for falsch in ("kein json", "[]", "null", {}, {"uni": "UC Davis", "modul": "x"}, {"uni": ["x"], "modul": {"name": "x"}}, {"uni": "UC Davis", "modul": {"name": " "}}):
        assert rufe(falsch)[0] == 400, falsch


def test_fokus():
    status, daten, dienst = rufe({"text": "günstig " * 200}, pfad="/fokus")
    assert (status, daten, len(dienst.text)) == (200, {"ziele": ["kosten"]}, 1000)
    for falsch in ({}, {"text": " "}, {"text": ["x"]}, "null"):
        assert rufe(falsch, pfad="/fokus")[0] == 400, falsch


def test_dateien_passen_zusammen():
    """Das Einrichtungsskript prüft dieselbe Modelldatei, die der Dienst lädt."""
    from abgleich import EMBEDDING, ORDNER, RERANKER, RERANKER_DATEI

    skript = (ORDNER / "einrichten.sh").read_text()
    assert f"modelle/{RERANKER}/{RERANKER_DATEI}" in skript and f"modelle/{EMBEDDING}/" in skript
