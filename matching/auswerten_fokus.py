"""Vergleicht auf gold_fokus.json, wie gut Stichwörter und Reranker aus einem Freitext Ziele und Bereiche erkennen.

`--schwellen` schreibt die gelernten Schwellen je Ziel nach fokus.json, dort liest sie der Dienst.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np

ORDNER = Path(__file__).parent
FOKUS = ORDNER / "fokus.json"


def guete(vorhersage, richtig):
    treffer = (vorhersage & richtig).sum()
    return {"Genauigkeit": treffer / max(vorhersage.sum(), 1), "Vollständigkeit": treffer / richtig.sum(),
            "F1": 2 * treffer / max(vorhersage.sum() + richtig.sum(), 1), "alles richtig": (vorhersage == richtig).all(1).mean()}


def schwellen(punkte, richtig):
    """Je Ziel der Median (manche Ziele bekommen vom Modell immer mehr Punkte) plus ein gemeinsamer Abstand mit dem besten F1."""
    mitte = np.median(punkte, 0)
    abstaende = np.unique(np.quantile(punkte - mitte, np.linspace(0.4, 0.99, 80)))
    return mitte + max(abstaende, key=lambda a: guete(punkte - mitte > a, richtig)["F1"])


def main():
    from abgleich import AUFGABE_FOKUS, Reranker

    fokus = json.loads(FOKUS.read_text())
    faelle = json.loads((ORDNER / "gold_fokus.json").read_text())["faelle"]
    reranker = Reranker()
    print(f"{len(faelle)} Texte\n\n| Aufgabe | Verfahren | Genauigkeit | Vollständigkeit | F1 | alles richtig |\n|---|---|---|---|---|---|")
    for art in ("ziele", "bereiche"):
        eintraege = fokus[art]
        richtig = np.array([[k in fall[art] for k in eintraege] for fall in faelle])
        woerter = np.array([[bool(re.search(e["woerter"], fall["text"].lower())) for e in eintraege.values()] for fall in faelle])
        punkte = np.array([reranker.punkte(fall["text"], [e["text"] for e in eintraege.values()], AUFGABE_FOKUS) for fall in faelle])
        # Schwellen für jeden Text nur an den anderen Texten lernen, sonst wäre das Ergebnis geschönt.
        andere = [np.arange(len(faelle)) != i for i in range(len(faelle))]
        modell = np.array([p > schwellen(punkte[a], richtig[a]) for p, a in zip(punkte, andere)])
        for name, vorhersage in {"Stichwörter": woerter, "Reranker": modell, "beides zusammen": modell | woerter}.items():
            print(f"| {art.title()} | {name} | " + " | ".join(f"{w:.2f}" for w in guete(vorhersage, richtig).values()) + " |")
        if art == "ziele" and "--schwellen" in sys.argv:
            for eintrag, schwelle in zip(eintraege.values(), schwellen(punkte, richtig)):
                eintrag["schwelle"] = round(float(schwelle), 2)
            FOKUS.write_text(json.dumps(fokus, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
