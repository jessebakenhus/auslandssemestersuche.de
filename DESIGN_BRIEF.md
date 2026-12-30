# Design-Brief: Auslandssemestersuche

## Vorbild und Stimmung

- **Karten-App:** links arbeiten, rechts der Globus. Er steht neben jedem Schritt und zeigt sofort, welche Hochschule vorn liegt.
- **Plakat in zwei Farben:** flächiges Rosa und Tiefgrün auf Weiß, eine kräftige Grotesk (Schibsted Grotesk, selbst gehostet).
- Stimmung: frisch, klar, verlässlich. Man soll Kosten in drei Sekunden vergleichen können.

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
- Ausgabe: die App selbst; frühere Entwürfe (Fahrplan, Atlas, Globus) stehen in der Git-Historie bis `5e81284`
- Schriften: nur auf dem Gerät vorhandene oder später selbst gehostete (die CSP erlaubt keine fremden Quellen)

## Zielgruppe

Studierende, vor allem im Bachelor, die ein Auslandssemester planen und mit knappem Budget Kosten, Förderung und Ziele vergleichen.

## Varianten

Höchstens 3.
