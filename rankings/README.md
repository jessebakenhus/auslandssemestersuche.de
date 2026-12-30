# Konsensrang

Rechnet aus sieben Hochschulrankings einen eigenen Rang mit Unsicherheit und je Fachbereich einen Fachrang. Ergebnis: `public/raenge.json`. Die Erklärung für Besucher steht in `src/pages/methodik.astro`.

```bash
uv run python holen.py       # Listen nach daten/listen.json, etwa 4 Minuten
uv run python konsens.py     # schreibt ../public/raenge.json, etwa 10 Sekunden
uv run python auswerten.py   # Kreuzvalidierung, etwa 6 Sekunden
uv run pytest
```

`holen.py` braucht vorher den Datensatz des Leiden Ranking (Open Edition 2026, CC0, [Zenodo 23598718](https://zenodo.org/records/23598718), 678 MB) als `daten/leiden.xlsx`. `daten/` steht nicht im Repo: Die Listen gehören ihren Herausgebern.

## Quellen

| Liste | Bezug | Bemerkung |
|---|---|---|
| ARWU 2026 und 27 Fachlisten | Schnittstelle von shanghairanking.com | erste 1.000, Fachlisten 50 bis 500 |
| CWUR 2026, mit Beschäftigungsrang | cwur.org | erste 2.000 |
| RUR 2026, gesamt und 6 Fächergruppen | roundranking.com | |
| Leiden Ranking Open Edition 2026 | Zenodo | nur Veröffentlichungen |
| THE, QS, U.S. News | Infoboxen der englischen Wikipedia, THE zusätzlich aus `unis.json` | Die Anbieter sperren automatische Abrufe. Lückenhaft, Jahrgänge gemischt. |

Weggelassen: SCImago (sperrt Abrufe), NTU (Kopien untersagt), URAP, Webometrics und U-Multirank (nicht ausgewertet).

## Modell

Hochschule *i* hat eine Stärke `s_i ~ N(0, 1)`. Ranking *r* sieht `z_ir = a_r + b_r · s_i + ε`, `ε ~ N(0, σ_r²)`. `z` ist der Normalwert des Rangs unter angenommenen 25.000 Hochschulen.

- **Bänder** wie 201–250 gehen als Intervall in die Likelihood ein, nicht als Mittelwert.
- **Ausreißer:** 2 % der Wahrscheinlichkeit sind gleichverteilt. Ein verwechselter Name verschiebt den Rang dadurch kaum.
- **Fehlende Einträge:** ARWU und CWUR bewerten alle und drucken nur die Spitze. Fehlt dort eine der 91 von Hand geprüften Hochschulen, liegt sie hinter dem letzten Platz. Bei allen anderen Listen heißt Fehlen nichts.
- **Lernen:** EM-Algorithmus mit Integration auf einem Gitter, an 1.237 Hochschulen mit mindestens drei Listen. Eine schwache Vorannahme auf σ verhindert, dass eine Liste als fehlerfrei gilt und allein bestimmt.
- **Gewicht einer Liste** ist `(b_r / σ_r)²`, normiert: U.S. News 0,27, ARWU 0,24, CWUR 0,19, THE 0,16, QS 0,06, RUR 0,05, Leiden 0,02.
- **Fachrang:** mittlerer Platz in den ARWU-Fachlisten des Bereichs (Zuordnung in `matching/fokus.json`). Für `sprachen` gibt es keine, dort zählen die Fächergruppen von RUR und Leiden; für `kunst` gibt es gar keine Liste. Lücken füllt das Modell mit 2.000 Ziehungen. Ein Faktormodell allein würde Fachstärken zum Durchschnitt hin verwischen.

## Auswertung

5.375 Ränge versteckt (5 Durchläufe) und aus den übrigen Listen vorhergesagt, Rangkorrelation nach Spearman:

| Verfahren | allein | Modell auf denselben Hochschulen | Durchläufe, in denen das Modell besser ist |
|---|---|---|---|
| Konsensmodell | 0,800 | 0,800 | – |
| Median der Ränge | 0,786 | 0,806 | 5 von 5 |
| Mittel der Ränge | 0,776 | 0,806 | 5 von 5 |
| Reciprocal Rank Fusion | 0,718 | 0,800 | 5 von 5 |
| nur QS | 0,758 | 0,843 | 5 von 5 |
| nur THE | 0,814 | 0,828 | 5 von 5 |

Die 80-%-Bereiche enthalten den echten Rang in 81 % der Fälle.

## Grenzen

- Das Modell belohnt Übereinstimmung, und die meisten Listen messen Forschung. QS (Ruf, Arbeitgeber) weicht ab und zählt wenig. Das ist eine Folge der Auswahl, kein Urteil über QS.
- Die Auswertung misst, wie gut sich ein Ranking aus anderen vorhersagen lässt. Sie misst nicht, ob eine Hochschule gut ist.
- Der Fachrang ist nicht eigens ausgewertet.
- 24 der 91 Hochschulen stehen in keiner Liste und bekommen beim Renommee 0 Punkte.
