// Liest Module aus dem Text eines Modulhandbuchs, mit Regeln statt KI. Ohne DOM, damit es sich testen lässt.
// Erkennt zwei Formen: die übliche Modulbeschreibung (Titel, darunter "Kennnummer", "Credit Points",
// "Studiensemester", "Inhalte") und beschriftete Titel wie "Modulbezeichnung: …".
// shortcut: andere Aufbauten erkennt es nicht; bei neuen Handbüchern hier Muster ergänzen.
const KENNNUMMER = /^Kennnummer\b/i;
const TITEL = /^(?:Modulbezeichnung|Modultitel|Modulname|Titel des Moduls|Module title)\s*(?::\s*(.*))?$/i;
const KOPFZEILE = /Seite \d+ von \d+/i;
const CODE = /^\p{Lu}{1,3} ?\d+(?:\.\d+)*:?\s+/u; // "D1.1: " oder "PF 1.3 "
// Beschriftung vor der Zahl darf in einer eigenen Zeile stehen; die Zahl vor der Einheit nur in derselben Zeile.
const ECTS = /(?:Credit\s*Points|Leistungspunkte|ECTS(?:-Punkte)?|Credits)\s*:?\s*(\d{1,2}(?:[.,]5)?)\b|(\d{1,2}(?:[.,]5)?)[ \t]*(?:ECTS|CP|LP)\b/i;
const SEMESTER = /(?:Studien|Fach)?semester\s*:?\s*(\d{1,2})\b/i;
const INHALT = /^(?:\d+\s+)?Inhalte?\s*:?$/i;
const ABSCHNITT = /^\d+\s+\p{L}/u; // "4 Lehr und Lernformen"

const zahl = (s) => (s ? Number(s.replace(",", ".")) : undefined);
const sauber = (s) => s.replace(/\s+/g, " ").trim();

const ohneTrennung = (text) => text.replace(/-\n(?=\p{Ll})/gu, ""); // "Studi-\nense-\nmester" → "Studiensemester"

// Text unter "Inhalte" bis zum nächsten nummerierten Abschnitt.
function inhalt(zeilen) {
  const start = zeilen.findIndex((z) => INHALT.test(z));
  if (start < 0) return undefined;
  const ende = zeilen.findIndex((z, i) => i > start && ABSCHNITT.test(z));
  const text = ohneTrennung(zeilen.slice(start + 1, ende < 0 ? undefined : ende).join("\n"));
  return sauber(text).slice(0, 300) || undefined;
}

function angaben(name, zeilen) {
  const text = ohneTrennung(zeilen.join("\n"));
  const ects = text.match(ECTS);
  return { name, ects: zahl(ects?.[1] ?? ects?.[2]), semester: text.match(SEMESTER)?.[1], inhalt: inhalt(zeilen) };
}

export function leseModule(text) {
  const zeilen = text.split("\n").map((z) => z.trim()).filter((z) => z && !KOPFZEILE.test(z));
  const anfang = (i) => KENNNUMMER.test(zeilen[i]) || TITEL.test(zeilen[i]);
  const module = [];
  for (let i = 0; i < zeilen.length; i++) {
    if (!anfang(i)) continue;
    let ende = i + 1;
    while (ende < zeilen.length && ende < i + 150 && !anfang(ende)) ende++;
    let name;
    if (KENNNUMMER.test(zeilen[i])) {
      // Der Titel steht davor, bei langen Titeln über zwei Zeilen.
      const [vorletzte = "", letzte = ""] = zeilen.slice(Math.max(0, i - 2), i);
      name = !CODE.test(letzte) && CODE.test(vorletzte) ? `${vorletzte} ${letzte}` : letzte;
    } else {
      const [, nachDoppelpunkt] = zeilen[i].match(TITEL);
      name = nachDoppelpunkt ?? (zeilen[i].includes(":") ? "" : zeilen[i + 1] ?? "");
    }
    name = sauber(name.replace(CODE, ""));
    if (name.length >= 3) module.push(angaben(name, zeilen.slice(i, ende)));
  }
  // Ein Modul steht oft mehrfach drin; das erste mit ECTS gewinnt.
  const gesehen = new Map();
  for (const m of module) {
    const key = m.name.toLowerCase();
    if (!gesehen.has(key) || (!gesehen.get(key).ects && m.ects)) gesehen.set(key, m);
  }
  return [...gesehen.values()].slice(0, 200);
}

// Wie viele der Module haben an einer Hochschule einen Kurs, und wie viele ECTS decken diese Kurse ab?
export function modulFit(module, kurse = {}) {
  const gefunden = module.filter((m) => kurse[m.name]?.kurs?.trim());
  const summe = (liste, ects) => liste.reduce((s, m) => s + (ects(m) || 0), 0);
  return { module: module.length, gefunden: gefunden.length, noetig: summe(module, (m) => m.ects), abgedeckt: summe(gefunden, (m) => kurse[m.name].ects) };
}
