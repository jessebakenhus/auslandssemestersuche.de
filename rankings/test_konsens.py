import numpy as np

from holen import band
from konsens import GITTER, lerne, rang, schluessel, staerken


def test_band():
    assert [band(t) for t in ("=141", "151–200", "1501+", "–", "1,201-1,400", "86 (tie)", "2 Top 0.1%")] == [
        (141, 141), (151, 200), (1501, 2000), None, (1201, 1400), (86, 86), (2, 2)]


def test_schluessel_trennt_verwechselbare_namen():
    assert schluessel("The University of Wisconsin–Madison") == schluessel("University of Wisconsin, Madison")
    assert schluessel("Università Cattolica") == schluessel("Universita Cattolica")
    assert schluessel("Newcastle University") != schluessel("University of Newcastle")


def test_modell_findet_staerke_und_verlaessliche_liste():
    zufall = np.random.default_rng(1)
    staerke = zufall.normal(size=400)
    rauschen = {"gut": 0.05, "mittel": 0.15, "schlecht": 0.6}
    platz = {r: np.round(rang(2 + 0.4 * staerke + s * zufall.normal(size=400))).clip(1) for r, s in rauschen.items()}
    baender = {r: np.stack([p, p], 1) for r, p in platz.items()}
    baender["mittel"] = np.stack([platz["mittel"] // 100 * 100 + 1, platz["mittel"] // 100 * 100 + 100], 1)  # Bänder statt genauer Ränge
    baender["schlecht"][:100] = np.nan
    parameter = lerne(baender)
    assert parameter["gut"][2] < parameter["mittel"][2] < parameter["schlecht"][2]
    geschaetzt = staerken(baender, parameter) @ GITTER
    assert np.corrcoef(geschaetzt, staerke)[0, 1] > 0.95


def test_fehlen_in_abgeschnittener_liste_senkt_nur_gepruefte():
    baender = {"kurz": np.array([[np.nan] * 2, [np.nan] * 2]), "lang": np.array([[800.0, 800.0]] * 2)}
    parameter = {"kurz": np.array([2, 0.4, -2]), "lang": np.array([2, 0.4, -1])}
    ohne, mit = staerken(baender, parameter, {"kurz": 500}, np.array([False, True])) @ GITTER
    assert mit < ohne
