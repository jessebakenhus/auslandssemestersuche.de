"""Holt die Kurse aus den offiziellen Verzeichnissen nach daten/kurse.json (nicht im Repo, die Texte gehören den Hochschulen).

shortcut: liest nur Verzeichnisse mit CourseLeaf-Aufbau; für andere Hochschulen braucht es einen eigenen Leser.
"""
import html
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import Request, urlopen

ORDNER = Path(__file__).parent
KURSE = ORDNER / "daten/kurse.json"

# Überschrift: "ECS 011 — Titel (4 units)", "COMP SCI 220 — TITEL" oder "CSC 215 Titel (Units: 4)"
KOPF = re.compile(r"^(?P<code>[A-Z][A-Z&/ ]*? ?\d+[A-Z]*)\s+(?:—\s*)?(?P<titel>.+?)\s*(?:\((?:Units?: )?[\d.\-–, ]+(?: units?)?\))?$")


def text(stueck):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", stueck))).replace("\u200b", "").strip()


def lies_kurse(seite, url):
    kurse = []
    for block in seite.split('<div class="courseblock">')[1:]:
        kopf, _, rest = re.sub(r"</?(?:b|strong|span)\b[^>]*>", "", block).partition("</p>" if "courseblocktitle" in block else "</h3>")
        treffer = KOPF.match(text(kopf))
        if not treffer or "This version has ended" in rest:
            continue
        # Voraussetzungen nennen andere Kurse und würden den Abgleich verfälschen.
        rest = re.split(r'<button|<div class="cb-extras|<div class="noindent notinpdf|<h4', rest)[0]
        rest = re.sub(r'<p class="courseblock(?:credits|extra)[^>]*>\s*(?:Prereq|\d).*?</p>', "", rest, flags=re.S)
        inhalt = re.sub(r"Prerequisite(?:s|\(s\))?:.*?(?:\.|$)", "", text(rest).removeprefix("Course Description:")).strip()
        titel = treffer["titel"]
        if inhalt:
            kurse.append({"code": treffer["code"], "titel": titel.title() if titel.isupper() else titel, "text": inhalt, "url": url})
    return kurse


def lade(url):
    with urlopen(Request(url, headers={"User-Agent": "kursabgleich"}), timeout=60) as antwort:
        return antwort.read().decode("utf-8", "replace")


def sammle(uni, start):
    pfad = re.escape(re.sub(r"^https://[^/]+", "", start))
    seiten = sorted({urljoin(start, html.unescape(h)) for h in re.findall(rf'href="({pfad}[^"/]+/)"', lade(start))})
    kurse = {}
    for url in seiten:
        time.sleep(0.3)  # Server der Hochschule schonen
        for kurs in lies_kurse(lade(url), url):
            kurse.setdefault(kurs["code"], kurs)
    # Lieber abbrechen, als still mit einem leeren Verzeichnis weiterzumachen.
    if len(kurse) < 100:
        raise SystemExit(f"{uni}: nur {len(kurse)} Kurse auf {len(seiten)} Seiten, hat sich der Aufbau geändert?")
    print(f"{uni}: {len(kurse)} Kurse aus {len(seiten)} Fächern", flush=True)
    return list(kurse.values())


def main():
    quellen = json.loads((ORDNER / "hochschulen.json").read_text())
    # Verschiedene Server gleichzeitig, je Server eine Seite nach der anderen.
    with ThreadPoolExecutor() as pool:
        alle = dict(zip(quellen, pool.map(sammle, quellen, quellen.values())))
    KURSE.parent.mkdir(exist_ok=True)
    KURSE.write_text(json.dumps(alle, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
