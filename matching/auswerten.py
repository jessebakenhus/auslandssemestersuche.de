"""Vergleicht drei Verfahren auf gold.json und misst die Zeit je Modul.

Die Treffer rechnet die GPU, falls vorhanden; die Zeit wird an fünf Fällen auf der CPU gemessen, wie auf Lambda.
"""
import json
import statistics
import time
from pathlib import Path

ORDNER = Path(__file__).parent


def kennzahlen(ergebnisse, k=5):
    """ergebnisse: Paare aus gefundenen Codes (bester zuerst) und den richtigen Codes."""
    raenge = [next((i for i, code in enumerate(gefunden[:k], 1) if code in richtig), None) for gefunden, richtig in ergebnisse]
    return {"treffer": sum(r is not None for r in raenge) / len(raenge), "mrr": sum(1 / r for r in raenge if r) / len(raenge)}


def main():
    import numpy as np
    from sklearn.feature_extraction.text import TfidfVectorizer

    from abgleich import Abgleich, kurs_text, modul_text

    abgleich, auf_cpu = Abgleich(), Abgleich(device="cpu")
    module = {m["name"]: m for m in json.loads((ORDNER / "daten/module.json").read_text())}
    gold = json.loads((ORDNER / "gold.json").read_text())["faelle"]
    codes = {uni: {k["code"] for k in kurse} for uni, kurse in abgleich.kurse.items()}
    for fall in gold:
        assert set(fall["kurse"]) <= codes[fall["uni"]], f"Unbekannter Kurs in gold.json: {fall}"

    tfidf = {}
    for uni in {f["uni"] for f in gold}:
        v = TfidfVectorizer(sublinear_tf=True)
        tfidf[uni] = (v, v.fit_transform(map(kurs_text, abgleich.kurse[uni])))

    def stichwort(uni, modul):
        v, matrix = tfidf[uni]
        werte = (matrix @ v.transform([modul_text(modul)]).T).toarray().ravel()
        return [abgleich.kurse[uni][i] for i in np.argsort(-werte)[:10]]

    verfahren = {"Stichwortsuche (TF-IDF)": stichwort, "Embeddings (e5-small)": abgleich.vorauswahl, "Embeddings + Qwen3-Reranker": abgleich.vorschlaege}
    zeitmessung = {**verfahren, "Embeddings (e5-small)": auf_cpu.vorauswahl, "Embeddings + Qwen3-Reranker": auf_cpu.vorschlaege}
    mit_kurs = [f for f in gold if f["kurse"]]
    print(f"{len(mit_kurs)} Fälle mit passendem Kurs, {len(gold) - len(mit_kurs)} ohne\n")
    print("| Verfahren | Treffer@1 | Treffer@5 | MRR@5 | Zeit je Modul (CPU, Median) |\n|---|---|---|---|---|")
    einzeln = {}
    for name, suche in verfahren.items():
        ergebnisse = [([k["code"] for k in suche(f["uni"], module[f["modul"]])], f["kurse"]) for f in mit_kurs]
        zeiten = []
        for fall in mit_kurs[:6]:
            start = time.perf_counter()
            zeitmessung[name](fall["uni"], module[fall["modul"]])
            zeiten.append(time.perf_counter() - start)
        zeiten = zeiten[1:]  # der erste Aufruf ist langsamer und zählt nicht
        einzeln[name] = ergebnisse
        print(f"| {name} | {kennzahlen(ergebnisse, 1)['treffer']:.0%} | {kennzahlen(ergebnisse)['treffer']:.0%} | {kennzahlen(ergebnisse)['mrr']:.2f} | {statistics.median(zeiten):.2f} s |")
    print(f"\nObergrenze für den Reranker, Treffer@10 der Embeddings: {kennzahlen(einzeln['Embeddings (e5-small)'], 10)['treffer']:.0%}")

    print("\nVerfehlt (Embeddings + Reranker):")
    for fall, (gefunden, _) in zip(mit_kurs, einzeln["Embeddings + Qwen3-Reranker"]):
        if not set(gefunden) & set(fall["kurse"]):
            print(f"- {fall['uni']}, {fall['modul']}: richtig {fall['kurse']}, gefunden {gefunden}")
    print("\nOhne passenden Kurs, trotzdem vorgeschlagen (Punkte über 0):")
    for fall in gold:
        if not fall["kurse"]:
            print(f"- {fall['uni']}, {fall['modul']}:", [(k["code"], k["punkte"]) for k in abgleich.vorschlaege(fall["uni"], module[fall["modul"]]) if k["punkte"] > 0])


if __name__ == "__main__":
    main()
