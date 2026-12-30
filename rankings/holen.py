"""Holt die Ranglisten nach daten/listen.json (nicht im Repo: Die Listen gehören ihren Herausgebern, nur Leiden ist CC0).

Format: {Liste: [[Hochschule, Land, bester Rang, schlechtester Rang], ...]}, bei Rang-Bändern wie 151–200 sind beide verschieden.
"""
import html
import json
import re
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from zipfile import ZipFile

ORDNER = Path(__file__).parent
LISTEN = ORDNER / "daten/listen.json"
LEIDEN = ORDNER / "daten/leiden.xlsx"
JAHR = 2026
BEREICHE = json.loads((ORDNER.parent / "matching/fokus.json").read_text())["bereiche"]


def lade(url):
    for versuch in range(5):
        try:
            with urlopen(Request(url, headers={"User-Agent": "kursabgleich"}), timeout=60) as antwort:
                return antwort.read()
        except HTTPError as fehler:
            if fehler.code != 429 or versuch == 4:
                raise
            time.sleep(int(fehler.headers.get("Retry-After") or 0) or 10 * 2**versuch)


def band(text):
    """'=141' -> (141, 141), '151–200' -> (151, 200), '1501+' -> (1501, 2000), ohne Zahl -> None."""
    zahlen = [int(z) for z in re.findall(r"\d+", re.sub(r"(?<=\d),(?=\d{3})", "", text))]
    if not zahlen or zahlen[0] == 0:
        return None
    if re.search(r"\d\s*\+", text):
        return zahlen[0], zahlen[0] + 499
    return zahlen[0], max(zahlen[:2]) if re.search(r"\d\s*[-–—]\s*\d", text) else zahlen[0]


def shanghai(pfad):
    zeilen = json.loads(lade(f"https://www.shanghairanking.com/api/pub/v1/{pfad}"))["data"]["rankings"]
    return [[z["univNameEn"], z["region"], *band(z["ranking"])] for z in zeilen if band(z["ranking"])]


def arwu():
    listen = {"ARWU": shanghai(f"arwu/rank?version={JAHR}")}
    for code in sorted({c for b in BEREICHE.values() for c in b["listen"] if c.startswith("AS")}):
        time.sleep(0.3)
        listen[code] = shanghai(f"gras/rank?version={JAHR}&subj_code={code}")
    return listen


def cwur():
    seite = lade(f"https://cwur.org/{JAHR}.php").decode("utf-8", "replace")
    zeilen = [[html.unescape(re.sub(r"<[^>]+>", " ", z)).strip() for z in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)] for tr in re.findall(r"<tr>(.*?)</tr>", seite, re.S)]
    zeilen = [z for z in zeilen if len(z) == 9]
    spalte = lambda nr: [[z[1], z[2], *band(z[nr].split()[0])] for z in zeilen if band(z[nr].split()[0])]
    return {"CWUR": spalte(0), "CWUR Karriere": spalte(5)}


def rur():
    verzeichnis = json.loads(lade("https://roundranking.com/data/search.json"))
    name = {u[0]: (u[1], verzeichnis["c"][str(u[3])][0]) for u in verzeichnis["u"]}
    listen = {}
    for nr, liste in enumerate(["RUR", "RUR Geist", "RUR Leben", "RUR Medizin", "RUR Natur", "RUR Sozial", "RUR Technik"], 1):
        zeilen = json.loads(lade(f"https://roundranking.com/data/rankings/s{nr}-{JAHR}.json"))["rows"]
        listen[liste] = [[*name[z[0]], z[1], z[1]] for z in zeilen]
    return listen


def leiden_blatt(nr):
    with ZipFile(LEIDEN) as datei:
        texte = [html.unescape(re.sub(r"<[^>]+>", "", t)) for t in re.findall(r"<si>(.*?)</si>", datei.read("xl/sharedStrings.xml").decode(), re.S)]
        zeitraum = max((t for t in texte if re.fullmatch(r"\d{4}–\d{4}", t)))
        # Spalten: A Name, C Land, D Fach, E Zeitraum, F nur Kernzeitschriften, G anteilig gezählt, BB untere Grenze von PP(top 10 %).
        zelle = lambda spalte, wert: rf'<c r="{spalte}\d+"[^>]*><v>{wert}</v></c>'
        zeile = re.compile((zelle("A", r"(\d+)") + zelle("B", r"\d+") + zelle("C", r"(\d+)") + zelle("D", r"(\d+)") + zelle("E", texte.index(zeitraum))
                            + zelle("F", 1) + zelle("G", 1) + r'(?:(?!</row>).)*?<c r="BB\d+"[^>]*><v>([^<]+)</v>').encode())
        treffer, rest = [], b""
        with datei.open(f"xl/worksheets/sheet{nr}.xml") as blatt:
            while stueck := blatt.read(1 << 24):
                stueck = rest + stueck
                ende = stueck.rfind(b"<row ")
                treffer += [(texte[int(t[1])], texte[int(t[2])], texte[int(t[3])], float(t[4])) for t in zeile.finditer(stueck, 0, ende)]
                rest = stueck[ende:]
        treffer += [(texte[int(t[1])], texte[int(t[2])], texte[int(t[3])], float(t[4])) for t in zeile.finditer(rest)]
    return treffer


def leiden():
    if not LEIDEN.exists():  # 678 MB, CC0
        LEIDEN.write_bytes(lade("https://zenodo.org/api/records/23598718/files/" + quote(f"CWTS Leiden Ranking Open Edition {JAHR} - Results.xlsx") + "/content"))
    with ProcessPoolExecutor(2) as pool:
        zeilen = [z for blatt in pool.map(leiden_blatt, (2, 3)) for z in blatt]
    listen = {}
    for fach in sorted({z[2] for z in zeilen}):
        # Leiden vergibt selbst keine Ränge. Sortiert wird nach der unteren Grenze, damit wenige Glückstreffer nicht reichen.
        sortiert = sorted((z for z in zeilen if z[2] == fach), key=lambda z: -z[3])
        listen["Leiden" if fach == "All sciences" else f"Leiden {fach}"] = [[z[0], z[1], i, i] for i, z in enumerate(sortiert, 1)]
    return listen


def wikipedia():
    """QS, US News und THE sperren automatische Abrufe; ihre Ränge stehen mit Quelle in den Infoboxen der Wikipedia."""
    vorlagen = ["Infobox university rankings", "Infobox US university ranking", "Infobox UK university rankings",
                "Infobox Australian university ranking", "Infobox Canadian university rankings", "Infobox Germany university rankings"]
    listen = {"QS": {}, "USNWR": {}, "THE": {}}
    for vorlage in vorlagen:
        weiter = {}
        while weiter is not None:
            time.sleep(1.5)
            daten = json.loads(lade("https://en.wikipedia.org/w/api.php?" + urlencode({
                "action": "query", "generator": "embeddedin", "geititle": f"Template:{vorlage}", "geinamespace": 0, "geilimit": 50,
                "prop": "revisions", "rvprop": "content", "rvslots": "main", "format": "json", "formatversion": 2} | weiter)))
            for seite in daten.get("query", {}).get("pages", []):
                text = seite["revisions"][0]["slots"]["main"]["content"] if seite.get("revisions") else ""
                land = re.search(r"\|\s*country\s*=\s*([^\n]*)", text)
                for liste in listen:
                    rang = re.search(rf"\|\s*{liste}_W\s*=\s*([^\n|<{{]*)", text)
                    jahr = re.search(rf"\|\s*{liste}_W_year\s*=\s*[^\n\d]*(20)?(\d\d)(?:\s*[-–/]\s*(?:20)?(\d\d))?", text)
                    # Ohne Jahresangabe gilt der Eintrag als aktuell, sonst zählen nur die letzten beiden Ausgaben.
                    if rang and band(rang[1]) and (not jahr or int(jahr[3] or jahr[2]) >= JAHR % 100 - 1):
                        listen[liste][seite["title"]] = [re.sub(r"\s*\(.*\)", "", seite["title"]), re.sub(r"[\[\]{}]|<.*", "", land[1]).strip() if land else "", *band(rang[1])]
            weiter = daten.get("continue")
    return {liste: list(zeilen.values()) for liste, zeilen in listen.items()}


def main():
    listen = {}
    with ThreadPoolExecutor() as pool:  # verschiedene Server gleichzeitig, je Server eine Anfrage nach der anderen
        for teil in pool.map(lambda quelle: quelle(), (arwu, cwur, rur, leiden, wikipedia)):
            listen |= teil
    for liste, zeilen in listen.items():
        # Lieber abbrechen, als still mit einer leeren Liste weiterzurechnen.
        if len(zeilen) < 50:
            raise SystemExit(f"{liste}: nur {len(zeilen)} Einträge, hat sich der Aufbau geändert?")
        print(f"{liste}: {len(zeilen)}")
    LISTEN.write_text(json.dumps(listen | {"stand": time.strftime("%Y-%m-%d")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
