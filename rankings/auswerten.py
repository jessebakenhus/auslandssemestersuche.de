"""Prüft den Konsens: Jeder fünfte bekannte Rang wird versteckt und aus den übrigen Listen vorhergesagt (fünffache Kreuzvalidierung)."""
import warnings
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy.special import ndtr
from scipy.stats import spearmanr

from konsens import GESAMT, GITTER, grenzen, lade, lerne, staerken, tabelle


def falte(nr):
    warnings.simplefilter("ignore", RuntimeWarning)  # Mittel über Hochschulen ohne übrigen Rang ist NaN und zählt nicht mit
    listen, zeilen, _ = lade()
    voll = tabelle(listen, GESAMT, zeilen)
    da = np.array([~np.isnan(voll[r][:, 0]) for r in GESAMT]).T
    genug = da.sum(1) >= 3
    voll, da = {r: b[genug] for r, b in voll.items()}, da[genug]
    versteckt = da & (np.random.default_rng(0).integers(0, 5, da.shape) == nr)
    rest = {r: np.where(versteckt[:, [j]], np.nan, voll[r]) for j, r in enumerate(GESAMT)}
    parameter = lerne(rest)
    verteilung = staerken(rest, parameter)
    raenge = np.array([rest[r].mean(1) for r in GESAMT]).T
    verfahren = {"Konsensmodell": verteilung @ GITTER, "Median der Ränge": -np.nanmedian(raenge, 1), "Mittel der Ränge": -np.nanmean(raenge, 1),
                 "Reciprocal Rank Fusion": np.nansum(1 / (60 + raenge), 1), "nur THE": -raenge[:, 0], "nur QS": -raenge[:, 1]}
    guete, abdeckung = {}, []
    for j, r in enumerate(GESAMT):
        w = versteckt[:, j]
        wahr = np.mean(grenzen(voll[r][w]), 0)
        a, b, log_sigma = parameter[r]
        stelle = (verteilung[w] * ndtr((wahr[:, None] - a - b * GITTER) / np.exp(log_sigma))).sum(1)
        abdeckung.append(((stelle > 0.1) & (stelle < 0.9)).mean())
        for name, werte in verfahren.items():
            ok = ~np.isnan(werte[w])
            if ok.sum() > 20:
                # Das Modell immer auf denselben Hochschulen wie das andere Verfahren, sonst ist der Vergleich schief.
                guete[name, r] = [spearmanr(v[w][ok], wahr[ok])[0] for v in (werte, verfahren["Konsensmodell"])]
    return guete, np.mean(abdeckung), versteckt.sum()


def main():
    with ProcessPoolExecutor(5) as pool:
        falten = list(pool.map(falte, range(5)))
    print(f"{sum(f[2] for f in falten)} versteckte Ränge, Rangkorrelation (Spearman) zwischen Vorhersage und echtem Rang\n")
    print("| Verfahren | allein | Konsensmodell auf denselben Hochschulen | Falten, in denen das Modell besser ist |\n|---|---|---|---|")
    for name in dict.fromkeys(n for n, _ in falten[0][0]):
        paare = np.array([np.mean([v for (n, _), v in f[0].items() if n == name], 0) for f in falten])
        print(f"| {name} | {paare[:, 0].mean():.3f} | {paare[:, 1].mean():.3f} | {'–' if name == 'Konsensmodell' else f'{(paare[:, 1] > paare[:, 0]).sum()} von 5'} |")
    print(f"\n80-%-Bereiche enthalten den echten Rang in {np.mean([f[1] for f in falten]):.0%} der Fälle.")


if __name__ == "__main__":
    main()
