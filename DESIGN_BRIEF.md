# Design-Brief: Auslandssemestersuche

## Vorbild und Stimmung

- **Schweizer Fahrplan:** strenges Raster, kräftige Linien statt Kästen, große gleich breite Ziffern, jede Hochschule eine Zeile wie eine Verbindung.
- **Reiseatlas:** Kartenpapier, Höhenlinien, das Register eines Atlas mit Punktlinien vom Ort zur Zahl.
- Stimmung: genau und verlässlich, mit etwas Fernweh. Man soll Kosten in drei Sekunden vergleichen können.

## Verbotsliste

- weiche Standard-Farbverläufe
- große leere Weißflächen
- zentrierter Allerwelts-Hero
- kitschige Überschriften („Dein Abenteuer wartet“)
- alles, was nach KI-generiert aussieht
- Glas-Look, Glühen, farbige Schatten
- Emojis, Flaggen-Emojis, Flugzeug- oder Globus-Clipart
- Großbuchstaben-Labels mit Sperrung
- erfundene Zahlen, Koordinaten oder Bewertungen: nur Werte aus `public/unis.json` und dem Ranking

## Format

- Medium: Web-App (Astro), Desktop 1280 px und Handy 390 px
- Ausgabe: HTML-Entwürfe in `entwurf/`, gezeigt wird Schritt 4 (Ranking mit Kostenbalken)
- Schriften: nur auf dem Gerät vorhandene oder später selbst gehostete (die CSP erlaubt keine fremden Quellen)

## Zielgruppe

Studierende, vor allem im Bachelor, die ein Auslandssemester planen und mit knappem Budget Kosten, Förderung und Ziele vergleichen.

## Varianten

Höchstens 3.
