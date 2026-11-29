# auslandssemestersuche.de

Lokale Web-App, die beim Finden eines Auslandssemesters hilft: Fragen oder freier Chat, Modulhandbuch hochladen, Recherche, einstellbares Ranking, Tabelle mit Vorschau fürs Learning Agreement.

## Starten

```bash
npm install
npm start
```

Dann http://localhost:3210 öffnen. `npm start` baut die Seite mit Astro und startet den Server. Tests: `npm test`

Beim Entwickeln laufen zwei Befehle nebeneinander, die Seite lädt dann unter http://localhost:4321 selbst neu:

```bash
npm run api
```

```bash
npm run dev
```

`npm run dev` nicht mit `--host` ins Netzwerk öffnen: Sonst können andere Geräte über deinen API-Schlüssel anfragen.

## KI-Schritte einschalten

Chat, PDF-Auswertung, Recherche und Kurssuche brauchen einen Anthropic-API-Schlüssel. Er gehört in die Datei `.env` (steht in `.gitignore`):

```
ANTHROPIC_API_KEY=dein-schlüssel
```

Ohne Schlüssel funktionieren Fragen, Ranking, Tabelle und selbst eingetragene Module. Mit Schlüssel kostet jede Anfrage Geld (Modell `claude-opus-5-5`, Websuche).

## Aufbau

| Datei | Inhalt |
|---|---|
| `server.js` | liefert die gebaute Seite (`dist/`) aus, prüft Eingaben, nimmt nur lokale Aufrufe an |
| `ai.js` | die vier Claude-Aufrufe |
| `src/pages/`, `src/layouts/`, `src/components/` | die Seite als Astro-Bausteine, je Schritt eine Komponente |
| `src/scripts/app.js` | Verhalten im Browser |
| `src/lib/ranking.js` | Kosten und Ranking |
| `src/styles/global.css` | Gestaltung |
| `public/unis.json` | Ausgangsdaten |

## Vor einer Veröffentlichung

- `public/unis.json` enthält Gebühren aus College-Contact-Profilen und THE-Ränge. Nutzungsrechte klären, auch bevor das Repository öffentlich wird.
- Der Server ist nur für den eigenen Rechner gebaut: Anmeldung, Mengenbegrenzung, Impressum und Datenschutzerklärung fehlen.
- Fördersätze entsprechen dem HSD-Stand (Erasmus+ 2026/27, PROMOS 2027).
