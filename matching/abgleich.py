"""Findet zu einem Modul passende Kurse: Embeddings wählen vor, der Reranker sortiert.

Aufruf `python abgleich.py` rechnet die Kurse einmal in Vektoren um (daten/vektoren.npz).
"""
import json
import os
from pathlib import Path

import llama_cpp
import numpy as np
from sentence_transformers import SentenceTransformer

ORDNER = Path(__file__).parent
MODELLE = ORDNER / "modelle"
VEKTOREN = ORDNER / "daten/vektoren.npz"
ZIELE = json.loads((ORDNER / "fokus.json").read_text())["ziele"]
EMBEDDING = "intfloat/multilingual-e5-small"
# 8-Bit-Fassung von Qwen/Qwen3-Reranker-0.6B: gleiche Treffer, aber 0,6 statt 2,4 GB (neue AWS-Konten erlauben nur 3 GB).
RERANKER = "ggml-org/Qwen3-Reranker-0.6B-Q8_0-GGUF"
RERANKER_DATEI = "qwen3-reranker-0.6b-q8_0.gguf"
AUFGABE = "Given a German university module, retrieve foreign university courses that teach the same content"
AUFGABE_FOKUS = "Decide whether the German statement of a student clearly expresses the wish or situation described in the document"


def modul_text(modul):
    return f"{modul['name']}. {modul.get('inhalt') or ''}".strip()


def kurs_text(kurs):
    return f"{kurs['titel']}. {kurs['text']}"


def lade_embedding(device=None):
    return SentenceTransformer(str(MODELLE / EMBEDDING), device=device, prompts={"query": "query: ", "document": "passage: "})


class Reranker:
    """Fragt das Modell je Kurs "passt er: yes oder no?" und vergleicht die Werte beider Antworten."""

    # Wortlaut aus der Vorlage des Modells (chat_template.jinja).
    ANFANG = (
        '<|im_start|>system\nJudge whether the Document meets the requirements based on the Query and the Instruct provided. '
        'Note that the answer can only be "yes" or "no".<|im_end|>\n<|im_start|>user\n<Instruct>: '
    )
    ENDE = "<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"

    def __init__(self):
        kerne = min(4, os.process_cpu_count())  # mehr bremst auf Macs, weil Sparkerne mitrechnen
        self.llm = llama_cpp.Llama(str(MODELLE / RERANKER / RERANKER_DATEI), n_ctx=1024, n_threads=kerne, n_threads_batch=kerne, n_gpu_layers=0, verbose=False)
        self.ja, self.nein = self._tokens("yes", True)[0], self._tokens("no", True)[0]

    def _tokens(self, text, steuerzeichen=False):
        # Fremde Texte ohne Steuerzeichen, damit ein Modultext die Vorlage nicht verändern kann.
        return self.llm.tokenize(text.encode(), add_bos=False, special=steuerzeichen)

    def punkte(self, frage, texte, aufgabe=AUFGABE):
        anfang = self._tokens(self.ANFANG + aufgabe + "\n<Query>: ", True) + self._tokens(frage)[:400] + self._tokens("\n<Document>:")
        ende = self._tokens(self.ENDE, True)
        self.llm.reset()
        self.llm.eval(anfang)
        ergebnis = []
        for text in texte:
            self.llm.n_tokens = len(anfang)  # der gemeinsame Anfang wird nur einmal gerechnet
            self.llm.eval(self._tokens(" " + text)[:300] + ende)
            werte = llama_cpp.llama_get_logits_ith(self.llm.ctx, -1)
            ergebnis.append(werte[self.ja] - werte[self.nein])
        return np.array(ergebnis)


class Abgleich:
    def __init__(self):
        self.kurse = json.loads((ORDNER / "daten/kurse.json").read_text())
        self.vektoren = dict(np.load(VEKTOREN))
        for uni, kurse in self.kurse.items():
            if len(self.vektoren.get(uni, [])) != len(kurse):
                raise SystemExit("Vektoren passen nicht zu den Kursen: python abgleich.py ausführen.")
        self.embedding = lade_embedding("cpu")
        self.reranker = Reranker()

    def vorauswahl(self, uni, modul, k=10):
        frage = self.embedding.encode_query(modul_text(modul), normalize_embeddings=True)
        return [self.kurse[uni][i] for i in np.argsort(-(self.vektoren[uni] @ frage))[:k]]

    def vorschlaege(self, uni, modul, k=5, vorauswahl=10):
        kurse = self.vorauswahl(uni, modul, vorauswahl)
        punkte = self.reranker.punkte(modul_text(modul), [kurs_text(kurs) for kurs in kurse])
        reihenfolge = np.argsort(-punkte)[:k]
        # Über 0 heißt: Das Modell hält "passt" für wahrscheinlicher als "passt nicht".
        return [{**kurse[i], "punkte": round(float(punkte[i]), 2)} for i in reihenfolge]

    def ziele(self, text):
        """Welche Ziele aus fokus.json der Freitext nennt. Die Schwellen stammen aus auswerten_fokus.py."""
        punkte = self.reranker.punkte(text, [z["text"] for z in ZIELE.values()], AUFGABE_FOKUS)
        return [name for (name, ziel), p in zip(ZIELE.items(), punkte) if p > ziel["schwelle"]]


def main():
    kurse = json.loads((ORDNER / "daten/kurse.json").read_text())
    modell = lade_embedding()
    np.savez(VEKTOREN, **{uni: modell.encode_document([kurs_text(k) for k in liste], batch_size=128, normalize_embeddings=True) for uni, liste in kurse.items()})


if __name__ == "__main__":
    main()
