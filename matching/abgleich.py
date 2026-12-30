"""Findet zu einem Modul passende Kurse: Embeddings wählen vor, der Reranker sortiert.

Aufruf `python abgleich.py` rechnet die Kurse einmal in Vektoren um (daten/vektoren.npz).
"""
import json
from pathlib import Path

import numpy as np
from sentence_transformers import CrossEncoder, SentenceTransformer

ORDNER = Path(__file__).parent
MODELLE = ORDNER / "modelle"
VEKTOREN = ORDNER / "daten/vektoren.npz"
EMBEDDING = "intfloat/multilingual-e5-small"
RERANKER = "Qwen/Qwen3-Reranker-0.6B"
AUFGABE = "Given a German university module, retrieve foreign university courses that teach the same content"


def _pfad(name):
    lokal = MODELLE / name
    return str(lokal) if lokal.exists() else name


def modul_text(modul):
    return f"{modul['name']}. {modul.get('inhalt') or ''}".strip()


def kurs_text(kurs):
    return f"{kurs['titel']}. {kurs['text']}"


def lade_embedding(device=None):
    return SentenceTransformer(_pfad(EMBEDDING), device=device, prompts={"query": "query: ", "document": "passage: "})


class Abgleich:
    def __init__(self, device=None):
        self.kurse = json.loads((ORDNER / "daten/kurse.json").read_text())
        self.vektoren = dict(np.load(VEKTOREN))
        for uni, kurse in self.kurse.items():
            if len(self.vektoren.get(uni, [])) != len(kurse):
                raise SystemExit("Vektoren passen nicht zu den Kursen: python abgleich.py ausführen.")
        self.embedding = lade_embedding(device)
        # float32, weil das gespeicherte bfloat16 auf der CPU um ein Vielfaches langsamer ist.
        self.reranker = CrossEncoder(_pfad(RERANKER), device=device, max_length=512, prompts={"abgleich": AUFGABE},
                                     default_prompt_name="abgleich", model_kwargs={"dtype": "float32"})

    def vorauswahl(self, uni, modul, k=10):
        frage = self.embedding.encode_query(modul_text(modul), normalize_embeddings=True)
        return [self.kurse[uni][i] for i in np.argsort(-(self.vektoren[uni] @ frage))[:k]]

    def vorschlaege(self, uni, modul, k=5, vorauswahl=10):
        kurse = self.vorauswahl(uni, modul, vorauswahl)
        punkte = self.reranker.predict([(modul_text(modul), kurs_text(kurs)) for kurs in kurse])
        reihenfolge = np.argsort(-punkte)[:k]
        # Logit über 0 heißt: Das Modell hält "passt" für wahrscheinlicher als "passt nicht".
        return [{**kurse[i], "punkte": round(float(punkte[i]), 2)} for i in reihenfolge]


def main():
    kurse = json.loads((ORDNER / "daten/kurse.json").read_text())
    modell = lade_embedding()
    np.savez(VEKTOREN, **{uni: modell.encode_document([kurs_text(k) for k in liste], batch_size=128, normalize_embeddings=True) for uni, liste in kurse.items()})


if __name__ == "__main__":
    main()
