# Kursabgleich

Findet zu einem Modul (deutsch) passende Kurse einer Gasthochschule (englisch), mit zwei kleinen offenen Modellen und ohne großes Sprachmodell:

1. `multilingual-e5-small` (MIT) wählt aus allen Kursen der Hochschule 10 vor.
2. `Qwen3-Reranker-0.6B` (Apache 2.0) sortiert sie nach Passung, als 8-Bit-Fassung mit `llama.cpp`. Sie trifft in der Auswertung genauso oft wie das Original und braucht 0,6 statt 2,4 GB.

Kursdaten: UC Davis, San Francisco State University, University of Wisconsin–Madison, zusammen 24.507 Kurse (Stand 30.12.2026).

## Vorläufiges Ergebnis

32 Fälle mit passendem Kurs aus 17 HSD-Modulen und 2 Hochschulen:

| Verfahren | Treffer@1 | Treffer@5 | MRR@5 | Zeit je Modul (Apple M5 Pro, CPU) |
|---|---|---|---|---|
| Stichwortsuche (TF-IDF) | 9 % | 25 % | 0,16 | unter 0,01 s |
| Embeddings | 25 % | 59 % | 0,37 | 0,01 s |
| Embeddings + Reranker | 47 % | 75 % | 0,58 | 1,4 s |

**Grenzen:** Die Musterlösung in `gold.json` ist vorläufig, von Claude nur nach Kurstiteln zugeordnet, und muss von Hand geprüft werden. 32 Fälle sind wenig, alle Module stammen von einer Hochschule. Die Stichwortsuche vergleicht deutsche mit englischen Texten ohne Übersetzung. Mehr als 78 % sind mit dieser Vorauswahl nicht drin, weil der richtige Kurs sonst nicht unter den 10 ist.

## Ziele aus dem Freitext

Derselbe Reranker liest unter `POST /fokus`, was jemandem wichtig ist: Er bewertet den Text gegen je einen Satz für sieben Ziele (`fokus.json`). Dafür ist kein weiteres Modell nötig, ein Text dauert auf dem Apple M5 Pro etwa 0,4 s.

48 Texte, Schwellen je Text nur an den anderen 47 gelernt:

| Aufgabe | Verfahren | Genauigkeit | Vollständigkeit | F1 |
|---|---|---|---|---|
| Ziele | Stichwörter | 0,89 | 0,47 | 0,62 |
| Ziele | Reranker | 0,76 | 0,73 | 0,74 |
| Ziele | beides zusammen | 0,73 | 0,78 | 0,75 |
| Bereiche | Stichwörter | 0,94 | 0,76 | 0,84 |
| Bereiche | Reranker | 0,30 | 0,48 | 0,37 |
| Bereiche | beides zusammen | 0,42 | 0,81 | 0,56 |

Deshalb erkennt die App **Fachbereiche nur mit Stichwörtern** im Browser und **Ziele mit beidem zusammen**. Der Reranker versteht „nach dem Studium bei Google arbeiten“, übersieht aber „in die Beratung“. Stichwörter sind umgekehrt blind für Verneinungen: „Das Wetter ist mir egal“ setzt den Standort. Die Häkchen bleiben deshalb sichtbar und änderbar.

**Grenzen:** Die 48 Texte in `gold_fokus.json` hat Claude geschrieben und zugeordnet, sie müssen von Hand geprüft werden. Echte Texte können anders aussehen.

```bash
uv run python auswerten_fokus.py              # Tabelle oben, etwa 1 Minute
uv run python auswerten_fokus.py --schwellen  # schreibt neue Schwellen nach fokus.json
```

## Lokal ausführen

Im Ordner `matching/`:

```bash
uv run python sammeln.py          # Kurse holen, etwa 5 Minuten
uv run python modelle_laden.py    # Modelle holen, 1,1 GB
uv run python abgleich.py         # Kurse in Vektoren umrechnen, etwa 1 Minute
node module.mjs handbuch.pdf      # nur für die Auswertung
uv run python auswerten.py
uv run pytest
```

`daten/` und `modelle/` stehen nicht im Repo: Die Kurstexte gehören den Hochschulen.

Mit der App zusammen: `uv run python lambda_app.py` und in einem zweiten Terminal im Hauptordner `PUBLIC_ABGLEICH_URL=http://localhost:3220/ npm start`.

## Auf AWS Lambda

Noch nicht ausprobiert. Voraussetzung sind Docker, die AWS CLI und die Dateien aus den ersten drei Schritten oben.

1. Image bauen: `docker build --platform linux/arm64 --provenance=false -t kursabgleich matching`, dann in ein ECR-Repository in `eu-central-1` laden.
2. Lambda aus dem Image anlegen: arm64, 6 GB Speicher als Startwert, 60 s Zeitlimit.
3. **Reservierte Parallelität auf 2 setzen.** Das begrenzt die Kosten, wenn jemand den Dienst massenhaft aufruft. Dazu eine Budget-Warnung einrichten.
4. Function URL ohne Anmeldung anlegen, CORS: Ursprung `https://auslandssemestersuche.de`, Methode `POST`, Header `content-type`.
5. Adresse auf GitHub als Actions-Variable `ABGLEICH_URL` eintragen und die Seite neu veröffentlichen. Ohne die Variable bleibt die Funktion aus.

Der Abschnitt „Kursvorschläge“ in der Datenschutzerklärung erscheint dann automatisch. Vorher prüfen.

## Weitere Hochschule

In `hochschulen.json` Name (wie in `public/unis.json`) und Adresse des Verzeichnisses eintragen. Das klappt nur bei Verzeichnissen mit CourseLeaf-Aufbau, vorher `robots.txt` prüfen. Danach `sammeln.py` und `abgleich.py` neu ausführen.
