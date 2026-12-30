"""Bildet aus vielen Ranglisten einen Konsens und schreibt ihn nach public/raenge.json.

Modell: Jede Hochschule i hat eine unbekannte Stärke s_i ~ N(0, 1). Liste r sieht davon z_ir = a_r + b_r * s_i + Rauschen(σ_r),
wobei z der Normalwert des Rangs ist (Rang 1 weit oben, Rang 12.500 von 25.000 bei 0). Rang-Bänder wie 151–200 sind Intervalle.
a, b und σ jeder Liste lernt ein EM-Algorithmus; eine Liste, die von den anderen oft abweicht, bekommt ein großes σ und zählt weniger.
"""
import json
import re
import unicodedata
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.special import ndtr, ndtri

ORDNER = Path(__file__).parent
FOKUS = ORDNER.parent / "matching/fokus.json"
ZIEL = ORDNER.parent / "public/raenge.json"
WELT = 25_000  # ungefähre Zahl der Hochschulen weltweit; legt nur die Skala fest
GITTER = np.linspace(-5, 5, 121)
AUSREISSER = 0.02  # fängt Namensverwechslungen und Tippfehler ab
GESAMT = ["THE", "QS", "ARWU", "USNWR", "CWUR", "RUR", "Leiden"]
# Diese Listen bewerten alle Hochschulen und drucken nur die Spitze: Wer fehlt, liegt dahinter. Bei den anderen heißt Fehlen nichts.
ABGESCHNITTEN = {"ARWU": 1000, "CWUR": 2000}


def schluessel(name):
    name = re.sub(r"\(.*?\)", "", name).replace("ß", "ss").replace("&", "and")
    name = "".join(c for c in unicodedata.normalize("NFD", name) if not unicodedata.combining(c)).lower()
    return " ".join(w for w in re.findall(r"[a-z0-9]+", name) if w not in ("the", "at"))


def normalwert(rang):
    return -ndtri(np.clip(rang / WELT, 1e-9, 1 - 1e-9))


def rang(z):
    return WELT * ndtr(-z)


def grenzen(liste):
    """Rang-Bänder (n, 2) -> untere und obere Grenze als Normalwert; NaN bleibt NaN."""
    return normalwert(liste[:, 1] + 0.5), normalwert(liste[:, 0] - 0.5)


def dichte(parameter, unten, oben):
    a, b, log_sigma = parameter
    mitte, sigma = a + b * GITTER, np.exp(log_sigma)
    p = ndtr((oben[:, None] - mitte) / sigma) - ndtr((unten[:, None] - mitte) / sigma)
    return (1 - AUSREISSER) * p + AUSREISSER * (oben - unten)[:, None] / 8


def abgeschnitten(parameter, letzter):
    a, b, log_sigma = parameter
    return (1 - AUSREISSER) * ndtr((normalwert(letzter + 0.5) - a - b * GITTER) / np.exp(log_sigma)) + AUSREISSER


def lerne(baender, runden=60):
    """baender: {Liste: (n, 2)-Feld mit NaN für fehlend}. Gibt je Liste (a, b, log σ) zurück."""
    da = {r: ~np.isnan(b[:, 0]) for r, b in baender.items()}
    grenze = {r: grenzen(b[da[r]]) for r, b in baender.items()}
    parameter = {r: np.array([np.mean((u + o) / 2), max(np.std((u + o) / 2), 0.1), np.log(0.2)]) for r, (u, o) in grenze.items()}
    vorher = -np.inf
    for _ in range(runden):
        gewicht = staerken(baender, parameter)
        guete = 0
        for r in baender:
            # Schwache Vorannahme zu σ: Ohne sie kann eine einzelne Liste als fehlerfrei gelten und den Konsens allein bestimmen.
            ziel = lambda p, r=r: -np.sum(gewicht[da[r]] * np.log(dichte(p, *grenze[r]))) + 0.02 * da[r].sum() * ((p[2] - np.log(0.2)) / 0.5) ** 2
            schritt = minimize(ziel, parameter[r], method="L-BFGS-B", bounds=[(-5, 5), (0.02, 5), (-4, 2)], options={"maxiter": 5})
            parameter[r], guete = schritt.x, guete - schritt.fun
        if abs(guete - vorher) < 1e-4 * abs(guete):
            break
        vorher = guete
    return parameter


def staerken(baender, parameter, letzte={}, geprueft=None):
    """Verteilung der Stärke je Hochschule auf dem Gitter. geprueft: Hochschulen, deren Fehlen in einer Liste sicher ist."""
    log_post = np.tile(-GITTER**2 / 2, (len(next(iter(baender.values()))), 1))
    for r, b in baender.items():
        da = ~np.isnan(b[:, 0])
        log_post[da] += np.log(dichte(parameter[r], *grenzen(b[da])))
        if r in letzte:
            log_post[~da & geprueft] += np.log(abgeschnitten(parameter[r], letzte[r]))
    gewicht = np.exp(log_post - log_post.max(1, keepdims=True))
    return gewicht / gewicht.sum(1, keepdims=True)


def quantil(gewicht, q):
    summe = np.cumsum(gewicht, 1)
    return np.array([np.interp(q, zeile, GITTER) for zeile in summe])


def typischer_rang(staerke, parameter, listen):
    """Der Rang, den die Listen im Mittel für diese Stärke vergeben."""
    return rang(np.mean([parameter[r][0] + parameter[r][1] * staerke for r in listen], 0))


def tabelle(listen, namen, zeilen):
    """{Liste: Einträge} -> {Liste: (n, 2)-Feld}; zeilen ordnet jedem Schlüssel seine Zeile zu."""
    ergebnis = {}
    for r in namen:
        feld = np.full((len(set(zeilen.values())), 2), np.nan)
        for name, _, von, bis in listen[r]:
            i = zeilen.get(schluessel(name))
            if i is not None and np.isnan(feld[i, 0]):
                feld[i] = von, bis
        ergebnis[r] = feld
    return ergebnis


def lade():
    listen = json.loads((ORDNER / "daten/listen.json").read_text())
    unis = json.loads((ORDNER.parent / "public/unis.json").read_text())
    andere = json.loads((ORDNER / "namen.json").read_text())
    zeilen, eigene = {}, {}
    for uni in unis:  # Schreibweisen und Außenstellen zeigen auf dieselbe Zeile wie der Hauptcampus
        # Der volle Name zuerst: „Curtin Singapore“ soll die Zeile der Curtin University bekommen.
        namen = [schluessel(n) for n in [*andere.get(uni["name"], []), uni["name"]]]
        nr = next((zeilen[n] for n in namen if n in zeilen), len(set(zeilen.values())))
        zeilen |= {n: nr for n in namen}
        eigene[uni["name"]] = nr
        # Die THE-Ränge in unis.json sind neuer als die in der Wikipedia.
        if von_bis := re.findall(r"\d+", uni["the"] or ""):
            listen["THE"].insert(0, [andere.get(uni["name"], [uni["name"]])[0], uni["land"], int(von_bis[0]), int(von_bis[-1])])
    for r in GESAMT:
        for name, *_ in listen[r]:
            zeilen.setdefault(schluessel(name), len(set(zeilen.values())) if schluessel(name) not in zeilen else 0)
    return listen, zeilen, eigene


def gewichte(parameter):
    """Wie viel eine Liste zum Konsens beiträgt: Je steiler (b) und je weniger Rauschen (σ), desto mehr."""
    info = {r: (b / np.exp(log_sigma)) ** 2 for r, (_, b, log_sigma) in parameter.items()}
    return {r: float(i / sum(info.values())) for r, i in info.items()}


def konsens(baender, geprueft):
    """Gesamtrang mit 80-%-Bereich. Gelernt wird an Hochschulen in mindestens drei Listen, geschätzt für alle."""
    anzahl = sum(~np.isnan(b[:, 0]) for b in baender.values())
    parameter = lerne({r: b[anzahl >= 3] for r, b in baender.items()})
    verteilung = staerken(baender, parameter, ABGESCHNITTEN, geprueft)
    raenge = [typischer_rang(s, parameter, baender) for s in (verteilung @ GITTER, quantil(verteilung, 0.9), quantil(verteilung, 0.1))]
    return parameter, anzahl, np.round(raenge).astype(int)


def fachrang(auftrag, ziehungen=2000):
    """Mittlerer Platz in den Fachlisten des Bereichs, mit 80-%-Bereich.

    Anders als beim Gesamtrang ist die Abweichung vom Durchschnitt hier gewollt: Wer im Fach vorn liegt, soll es bleiben.
    Deshalb zählt der Platz selbst. Nur wo eine Hochschule in einer Fachliste fehlt, ergänzt ihn das Modell aus den übrigen Listen.
    """
    baender, fachlisten, letzte, zeilen = auftrag
    anzahl = sum(~np.isnan(baender[r][:, 0]) for r in fachlisten)
    parameter = lerne({r: b[anzahl > 0] for r, b in baender.items()})
    verteilung = staerken(baender, parameter, letzte, np.isin(np.arange(len(anzahl)), zeilen))[zeilen]
    zufall = np.random.default_rng(0)
    staerke = np.array([zufall.choice(GITTER, ziehungen, p=v) for v in verteilung])
    werte = []
    for r in fachlisten:
        a, b, log_sigma = parameter[r]
        mitte, sigma = a + b * staerke, np.exp(log_sigma)
        # Wer in einer abgeschnittenen Liste fehlt, liegt hinter ihrem letzten Platz.
        grenze = ndtr((normalwert(letzte[r] + 0.5) - mitte) / sigma) if r in letzte else 1
        ergaenzt = mitte + sigma * ndtri(np.clip(zufall.random(mitte.shape) * grenze, 1e-12, 1 - 1e-12))
        unten, oben = (g[:, None] for g in grenzen(baender[r][zeilen]))
        werte.append(np.where(np.isnan(unten), ergaenzt, unten + (oben - unten) * zufall.random(mitte.shape)))
    z = np.mean(werte, 0)
    return anzahl[zeilen], np.round([rang(z.mean(1)), rang(np.quantile(z, 0.9, 1)), rang(np.quantile(z, 0.1, 1))]).astype(int)


def main():
    listen, zeilen, eigene = lade()
    baender = tabelle(listen, GESAMT, zeilen)
    parameter, anzahl, raenge = konsens(baender, np.isin(np.arange(len(set(zeilen.values()))), list(eigene.values())))
    karriere = tabelle(listen, ["CWUR Karriere"], zeilen)["CWUR Karriere"][:, 0]

    gelistet = {name: i for name, i in eigene.items() if anzahl[i]}  # ohne eine einzige Liste gibt es auch keinen Rang
    bereiche = {b: angaben["listen"] for b, angaben in json.loads(FOKUS.read_text())["bereiche"].items() if angaben["listen"]}
    alle = {"Gesamt": np.where(anzahl[:, None] > 0, raenge[[0, 0]].T, np.nan)}
    auftraege = []
    for namen in bereiche.values():
        # AS… sind Ranglisten genau für das Fach; RUR und Leiden fassen ganze Fächergruppen zusammen und helfen nur beim Ergänzen.
        fachlisten = [r for r in namen if r.startswith("AS")] or namen
        auftraege.append((tabelle(listen, namen, zeilen) | alle, fachlisten, {r: max(z[3] for z in listen[r]) for r in namen if r.startswith("AS")}, list(gelistet.values())))
    with ProcessPoolExecutor() as pool:
        je_fach = dict(zip(bereiche, pool.map(fachrang, auftraege)))

    # Je Rang: [Platz, bester und schlechtester Platz im 80-%-Bereich, Zahl der Listen]
    eintrag = lambda raenge, anzahl, i: [*map(int, raenge[:, i]), int(anzahl[i])]
    unis = {name: {"rang": eintrag(raenge, anzahl, i), "karriere": None if np.isnan(karriere[i]) else int(karriere[i]),
                   "faecher": {b: eintrag(r, n, nr) for b, (n, r) in je_fach.items()}} for nr, (name, i) in enumerate(gelistet.items())}
    listen_info = {r: {"hochschulen": len(listen[r]), "gewicht": round(g, 2)} for r, g in gewichte(parameter).items()}
    zeile = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    ZIEL.write_text('{"stand":%s,"listen":%s,"unis":{\n%s\n}}\n' % (zeile(listen["stand"]), zeile(listen_info), ",\n".join(f"{zeile(n)}:{zeile(u)}" for n, u in unis.items())))


if __name__ == "__main__":
    main()
