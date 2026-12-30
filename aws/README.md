# Umgebungen und Auslieferung

| | Entwicklung | Test | Produktion |
|---|---|---|---|
| Seite | `npm run dev`, Port 3210 | privater S3-Speicher hinter CloudFront, für Suchmaschinen gesperrt | GitHub Pages, auslandssemestersuche.de |
| Abgleich-Dienst | `lambda_app.py`, Port 3220 | Lambda `kursabgleich-test` | Lambda `kursabgleich-prod` |
| KI-Recherche | ja, mit eigenem Schlüssel | nein | nein |
| Ausgeliefert | – | bei jedem Push auf `main`, nach allen Prüfungen | nur von Hand: Actions → „Auf GitHub Pages veröffentlichen“ |

```mermaid
flowchart LR
  push[Push auf main] --> pruefen[Tests, cfn-lint, shellcheck]
  pruefen --> bauen[ARM-Image bauen, im Container prüfen]
  bauen --> test[Lambda test + Testseite, Probeaufruf]
  test -- von Hand --> prod[Lambda prod, dasselbe Image]
  prod --> seite[GitHub Pages]
```

- **Dasselbe Image:** Die Produktion baut nichts neu. Sie übernimmt über den Digest genau das Image, das in der Testumgebung läuft.
- **Kein gespeicherter Schlüssel:** GitHub meldet sich per OIDC an. Jede Umgebung hat eine eigene Rolle, die nur ihre eigenen Ressourcen ändern darf. Die Rolle für die Produktion gilt nur in der GitHub-Umgebung `github-pages`.
- **Kostenschutz:** höchstens 2 Aufrufe gleichzeitig je Umgebung, E-Mail ab 500 Aufrufen pro Stunde, bei Fehlern und bei der Hälfte des Monatsbudgets (10 $). Das Budget warnt nur, es schaltet nichts ab.

Ohne eingerichtetes AWS überspringt GitHub die AWS-Schritte. Die Seite funktioniert dann ohne Kursvorschläge und erkennt Ziele im Freitext nur nach Stichwörtern.

**Stand:** Vorlagen und Skript sind nur mit `cfn-lint`, `shellcheck` und `actionlint` geprüft, noch nicht auf AWS gelaufen. Image und Startzeit zeigen sich erst beim ersten Lauf.

## Einmal einrichten

Alles läuft im Browser, auf dem Mac ist nichts zu installieren.

1. AWS-Konto anlegen und Zwei-Faktor-Anmeldung einschalten. Ein neues Konto im „Free plan“ schließt AWS nach 6 Monaten oder wenn das Guthaben verbraucht ist. Für den Dauerbetrieb vorher auf „Paid plan“ wechseln.
2. In der AWS-Konsole die Region Frankfurt (eu-central-1) wählen und CloudShell öffnen:
   ```bash
   git clone https://github.com/jessebakenhus/auslandssemestersuche.de && cd auslandssemestersuche.de
   ```
   ```bash
   aws cloudformation deploy --region eu-central-1 --stack-name kursabgleich-konto --template-file aws/konto.yaml --capabilities CAPABILITY_NAMED_IAM CAPABILITY_AUTO_EXPAND --parameter-overrides EMail=DEINE-ADRESSE
   ```
3. Die Bestätigungsmail von AWS anklicken, sonst kommen keine Alarme an.
4. Auf GitHub unter Settings → Secrets and variables → Actions → Variables die Variable `AWS_KONTO` mit der 12-stelligen Kontonummer anlegen.
5. Unter Actions „Prüfen“ starten. Der erste Lauf holt Kurse und Modelle und dauert länger. Am Ende steht die Adresse der Testseite.
6. Testseite ansehen, dann „Auf GitHub Pages veröffentlichen“ starten. Vorher die Datenschutzerklärung lesen: Der Abschnitt zum Dienst erscheint automatisch.

## Betrieb

- **Zurück zu einem alten Stand:** Änderung mit `git revert` zurücknehmen, Testumgebung abwarten, erneut veröffentlichen.
- **Mehr Leistung:** Erlaubt das Konto mehr als 3.008 MB, in beiden Workflows `SPEICHER: 6144` als Umgebungsvariable setzen.
- **Erste Auslieferung fehlgeschlagen:** Steht der Stack auf `ROLLBACK_COMPLETE`, muss er in der CloudFormation-Konsole gelöscht werden, bevor es neu geht.
- **Kosten:** Lambda ist bis 1 Mio. Aufrufe und 400.000 GB-Sekunden im Monat frei, bei 3.008 MB sind das etwa 136.000 Sekunden Rechenzeit. Dazu kommt der Speicher für bis zu vier Images in ECR. Preise vorher bei AWS nachsehen.
- **Alles löschen:** den S3-Speicher `kursabgleich-testseite-…` und das ECR-Repository leeren, dann die Stacks `kursabgleich-prod`, `kursabgleich-test` und zuletzt `kursabgleich-konto` löschen.
