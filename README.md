# auslandssemestersuche.de

Lokale Web-App, die beim Finden eines Auslandssemesters hilft: Fragen, Recherche, einstellbares Ranking und je Hochschule ein Modul-Fit (eigene Module oder Modulhandbuch gegen Kurse vor Ort) fürs Learning Agreement.

## Starten

```bash
npm install
npm start
```

Dann http://localhost:3210 öffnen. `npm start` baut die App mit Astro und startet den Node-Server aus `dist/server/`. Tests: `npm test`

Beim Entwickeln reicht `npm run dev` (ebenfalls Port 3210): Seite und API laufen in einem Prozess, die Seite lädt bei Änderungen selbst neu.

`npm run dev` nicht mit `--host` ins Netzwerk öffnen: Sonst können andere Geräte über deinen API-Schlüssel anfragen.

## KI-Schritte einschalten

Nur Recherche und Kurssuche brauchen einen API-Schlüssel, weil sie im Web suchen. Das Modulhandbuch wird ohne KI im Browser gelesen (pdf.js und Regeln in `src/lib/modulhandbuch.js`). Der Schlüssel ist von OpenAI oder Anthropic und gehört in die Datei `.env` (steht in `.gitignore`), eine der beiden Zeilen reicht:

```
OPENAI_API_KEY=dein-schlüssel
ANTHROPIC_API_KEY=dein-schlüssel
```

Sind beide gesetzt, nimmt die App OpenAI. Das OpenAI-Modell lässt sich mit `OPENAI_MODEL` ändern (Standard `gpt-6.2-astra`).

Ohne Schlüssel funktionieren Fragen, Modulhandbuch, Ranking und Tabelle. Mit Schlüssel kostet jede Anfrage Geld (Websuche, Modell `claude-opus-5-5` oder das OpenAI-Modell).

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/api/route.js` | API-Endpunkt, liest den Schlüssel zur Laufzeit |
| `src/lib/api.js` | prüft Eingaben, ruft die KI, übersetzt Fehler |
| `src/lib/ai.js` | die zwei KI-Aufrufe mit Websuche, für Claude und OpenAI |
| `src/lib/modulhandbuch.js` | liest Module aus dem PDF-Text, ohne KI |
| `src/middleware.js` | nimmt nur lokale Aufrufe an, setzt CSP |
| `src/pages/`, `src/layouts/`, `src/components/` | die Seite als Astro-Bausteine; Angaben, Ranking und Globus in einer Ansicht |
| `src/scripts/app.js` | Verhalten im Browser |
| `src/lib/ranking.js` | Kosten und Ranking |
| `src/styles/global.css` | Gestaltung |
| `public/unis.json` | Ausgangsdaten |
| `matching/` | Kursvorschläge mit offenen Modellen (Python), siehe [matching/README.md](matching/README.md) |

## Vor einer Veröffentlichung

- `public/unis.json` enthält Gebühren aus College-Contact-Profilen und THE-Ränge. Nutzungsrechte klären, auch bevor das Repository öffentlich wird.
- Der Server mit KI ist nur für den eigenen Rechner gebaut: Anmeldung und Mengenbegrenzung fehlen.
- Fördersätze entsprechen dem HSD-Stand (Erasmus+ 2026/27, PROMOS 2027).

## GitHub Pages

`npm run build:pages` baut eine statische Version ohne KI nach `dist-pages/`. Veröffentlicht wird sie nur von Hand:

1. Nutzungsrechte klären (siehe oben) und Angaben in `src/lib/betreiber.js` eintragen.
2. Auf GitHub unter Settings → Pages als Quelle „GitHub Actions“ wählen und die Domain `auslandssemestersuche.de` eintragen.
3. Bei Strato die DNS-Einträge setzen. MX-Einträge bleiben, sonst kommen keine E-Mails mehr an.
   - A: `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - AAAA: `2606:50c0:8000::153`, `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`
   - CNAME für `www`: `jessebakenhus.github.io`
4. Unter Actions „Auf GitHub Pages veröffentlichen“ starten.
5. Sobald GitHub das Zertifikat ausgestellt hat, unter Settings → Pages „Enforce HTTPS“ einschalten.
