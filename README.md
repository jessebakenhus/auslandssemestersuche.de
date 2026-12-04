# auslandssemestersuche.de

Lokale Web-App, die beim Finden eines Auslandssemesters hilft: Fragen oder freier Chat, Modulhandbuch hochladen, Recherche, einstellbares Ranking, Tabelle mit Vorschau fürs Learning Agreement.

## Starten

```bash
npm install
npm start
```

Dann http://localhost:3210 öffnen. `npm start` baut die App mit Astro und startet den Node-Server aus `dist/server/`. Tests: `npm test`

Beim Entwickeln reicht `npm run dev` (ebenfalls Port 3210): Seite und API laufen in einem Prozess, die Seite lädt bei Änderungen selbst neu.

`npm run dev` nicht mit `--host` ins Netzwerk öffnen: Sonst können andere Geräte über deinen API-Schlüssel anfragen.

## KI-Schritte einschalten

Chat, PDF-Auswertung, Recherche und Kurssuche brauchen einen API-Schlüssel von OpenAI oder Anthropic. Er gehört in die Datei `.env` (steht in `.gitignore`), eine der beiden Zeilen reicht:

```
OPENAI_API_KEY=dein-schlüssel
ANTHROPIC_API_KEY=dein-schlüssel
```

Sind beide gesetzt, nimmt die App OpenAI. Das OpenAI-Modell lässt sich mit `OPENAI_MODEL` ändern (Standard `gpt-6.2-astra`).

Ohne Schlüssel funktionieren Fragen, Ranking, Tabelle und selbst eingetragene Module. Mit Schlüssel kostet jede Anfrage Geld (Websuche, Modell `claude-opus-5-5` oder das OpenAI-Modell).

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/pages/api/[route].js` | API-Endpunkt, liest den Schlüssel zur Laufzeit |
| `src/lib/api.js` | prüft Eingaben, ruft die KI, übersetzt Fehler |
| `src/lib/ai.js` | die vier KI-Aufrufe, für Claude und OpenAI |
| `src/middleware.js` | nimmt nur lokale Aufrufe an, setzt CSP |
| `src/pages/`, `src/layouts/`, `src/components/` | die Seite als Astro-Bausteine, je Schritt eine Komponente |
| `src/scripts/app.js` | Verhalten im Browser |
| `src/lib/ranking.js` | Kosten und Ranking |
| `src/styles/global.css` | Gestaltung |
| `public/unis.json` | Ausgangsdaten |

## Vor einer Veröffentlichung

- `public/unis.json` enthält Gebühren aus College-Contact-Profilen und THE-Ränge. Nutzungsrechte klären, auch bevor das Repository öffentlich wird.
- Der Server ist nur für den eigenen Rechner gebaut: Anmeldung, Mengenbegrenzung, Impressum und Datenschutzerklärung fehlen.
- Fördersätze entsprechen dem HSD-Stand (Erasmus+ 2026/27, PROMOS 2027).
