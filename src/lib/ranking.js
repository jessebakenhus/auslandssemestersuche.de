// Kosten, Förderung und Ranking. Ohne DOM, damit es sich testen lässt.
import { bereicheVon, mitFachranking } from "./fokus.js";

export const KRITERIEN = {
  kosten: "Niedrige Kosten",
  renommee: "Renommee (Konsensrang)",
  staerke: "Stark in deinem Fach",
  karriere: "Karriere der Absolventen",
  sprache: "Wenig Sprachnachweis",
  standort: "Standort (Schätzung)",
  fach: "Passende Kurse",
};

// So wird aus einer Angabe ein Wert von 0 bis 100; steht auf der Seite und muss zu werte() passen.
export const MASSSTAB = {
  kosten: "0 € Eigenanteil sind 100, ab 20.000 € sind es 0, dazwischen gleichmäßig.",
  renommee: "Rang 1 ist 100, Rang 100 noch 37, ab Rang 1.500 oder ohne Rang 0. Der Rang ist ein Konsens aus THE, QS, ARWU, US News, CWUR, RUR und Leiden. Gilt er nur für den Hauptcampus oder die Mutteruniversität, gehen 15 ab.",
  staerke: "Gleicher Maßstab, aber mit dem mittleren Platz in den Ranglisten für dein Fach. Bei mehreren Bereichen zählt der Durchschnitt.",
  karriere: "Gleicher Maßstab mit dem Karriererang von CWUR. Er zählt, wie viele Absolventen Spitzenpositionen in großen Unternehmen hatten, gemessen an der Größe der Hochschule.",
  sprache: "Aufwand 1 (kein Nachweis) ist 100, Aufwand 4,5 (hoher Testwert) ist 0.",
  standort: "Note 1 ist 100, Note 6 ist 0. Die Noten sind geschätzt.",
  fach: "Anteil passender Kurse in Prozent, aus der Recherche.",
};

// Fördersätze wie im Ausgangsranking: Erasmus+ 2026/27, PROMOS 2027 (HSD), Euro pro Monat.
const ERASMUS = { Norwegen: 600, Finnland: 600, Niederlande: 540, Österreich: 540, Portugal: 540, Griechenland: 540, Spanien: 540, Türkei: 540 };
const PROMOS = {
  Australien: 450, Neuseeland: 450, USA: 550, Kanada: 350, Großbritannien: 450, Japan: 550, Südkorea: 550,
  Singapur: 550, Malaysia: 450, Thailand: 450, Vietnam: 450, "Sri Lanka": 550, VAE: 450,
};
const STUFEN = { keiner: 1, b2: 1.5, c1: 2.5, ielts60: 3, ielts65: 3.5, ielts70: 4.5 };

const clamp = (v) => Math.min(1, Math.max(0, v));
const zahl = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

// Eigene Kosten je Hochschule (anpassungen[name] = { gebuehr, leben, flug }) ersetzen die hinterlegten; original hält diese fest.
export const mitAnpassungen = (unis, anpassungen) => unis.map((u) => {
  const eigene = anpassungen[u.name];
  return eigene ? { ...u, ...eigene, original: u } : u;
});

export function kosten(uni, profil) {
  const monate = uni.monate ?? 5;
  const [gebuehr, leben, flug] = [zahl(uni.gebuehr), zahl(uni.leben), zahl(uni.flug)];
  if (gebuehr === null || leben === null || flug === null) return null;
  const erasmus = uni.weg === "Partner" ? (ERASMUS[uni.land] ?? 0) * monate : 0;
  const promos = !erasmus && profil.promos ? (PROMOS[uni.land] ?? 0) * monate : 0;
  // Auslands-BAföG: Gebühren bis 5.600 € plus Reisepauschale, nur mit Anspruch.
  const bafoeg = profil.bafoeg === "ja" ? Math.min(gebuehr, 5600) + (uni.region === "Europa" ? 250 : 500) : 0;
  // Eigene Angabe für Stipendien und Zuschüsse; als Text aus dem Formular.
  const weitere = Math.max(0, Number(profil.stipendium) || 0);
  const brutto = gebuehr + leben * monate + flug;
  return { monate, gebuehr, leben: leben * monate, flug, brutto, erasmus, promos, bafoeg, weitere, netto: Math.max(0, brutto - erasmus - promos - bafoeg - weitere) };
}

// Balkenmaße in Prozent der gemeinsamen Skala; abstand < 0 heißt über dem Budget.
export function balken(k, budget, skala) {
  const prozent = (v) => Math.min(100, (v / skala) * 100);
  const hatBudget = budget > 0;
  return {
    anteil: prozent(k.netto),
    foerderung: prozent(k.brutto) - prozent(k.netto),
    marke: hatBudget ? prozent(budget) : null,
    abstand: hatBudget ? Math.round(budget - k.netto) : null,
  };
}

// Wert von 0 (schlecht) bis 1 (gut) für einen Rang; ohne Rang (null) 0.
function rangwert(rang, uni) {
  if (!rang) return 0;
  const abzug = /Hauptcampus|Extension|Stiftung/.test(uni.theHinweis ?? "") ? 0.15 : 0;
  return clamp(1 - Math.log(rang) / Math.log(1500) - abzug);
}
// undefined = unbekannt (recherchierte Hochschulen), null = in keiner Liste. Recherchierte haben höchstens einen THE-Rang.
function renommee(uni) {
  if (uni.rang !== undefined) return rangwert(uni.rang?.[0], uni);
  if (!uni.the) return null;
  const rang = String(uni.the).match(/\d+/g)?.map(Number);
  return rangwert(rang && rang.reduce((a, b) => a + b) / rang.length, uni);
}
function staerke(uni, profil) {
  const bereiche = mitFachranking(bereicheVon(profil));
  if (!bereiche.length || uni.faecher === undefined) return null;
  return bereiche.reduce((s, b) => s + rangwert(uni.faecher?.[b][0], uni), 0) / bereiche.length;
}

// Ränge aus public/raenge.json (rankings/konsens.py) an die Hochschulen hängen; wer dort fehlt, steht in keiner Liste.
export const mitRaengen = (unis, raenge) => unis.map((u) => ({ ...u, rang: null, karriere: null, faecher: null, ...raenge.unis[u.name] }));

export const sprachnote = (uni) => uni.sprachnote ?? STUFEN[uni.stufe];

export function werte(uni, profil) {
  const k = kosten(uni, profil);
  const note = sprachnote(uni);
  return {
    kosten: k ? clamp(1 - k.netto / 20000) : null,
    renommee: renommee(uni),
    staerke: staerke(uni, profil),
    karriere: uni.karriere === undefined ? null : rangwert(uni.karriere, uni),
    sprache: note ? clamp((4.5 - note) / 3.5) : null,
    standort: uni.standort ? clamp((6 - uni.standort) / 5) : null,
    fach: zahl(uni.fach) === null ? null : clamp(uni.fach / 100),
  };
}

export function ranking(unis, profil, gewichte) {
  const summe = Object.keys(KRITERIEN).reduce((s, k) => s + (gewichte[k] || 0), 0);
  return unis
    .map((uni) => {
      const w = werte(uni, profil);
      // Unbekanntes zählt neutral (0,5), damit Lücken weder helfen noch stark schaden.
      const beitraege = Object.keys(KRITERIEN).map((k) => {
        const anteil = summe ? (gewichte[k] || 0) / summe : 0;
        return { k, wert: w[k], anteil, punkte: anteil * (w[k] ?? 0.5) * 100 };
      });
      const staerken = Object.keys(KRITERIEN)
        .filter((k) => gewichte[k] > 0 && w[k] >= 0.6)
        .sort((a, b) => gewichte[b] * w[b] - gewichte[a] * w[a])
        .slice(0, 2);
      const unbekannt = Object.keys(KRITERIEN).filter((k) => gewichte[k] > 0 && w[k] === null);
      return { uni, kosten: kosten(uni, profil), passung: Math.round(beitraege.reduce((s, b) => s + b.punkte, 0)), beitraege, staerken, unbekannt };
    })
    .sort((a, b) => b.passung - a.passung || a.uni.name.localeCompare(b.uni.name, "de"));
}

// Woran der Abstand zweier Einträge am meisten liegt; null bei gleicher Passung.
export function unterschied(vorn, hinten) {
  if (vorn.passung === hinten.passung) return null;
  const [groesster] = vorn.beitraege.map((b, i) => ({ k: b.k, punkte: b.punkte - hinten.beitraege[i].punkte })).sort((a, b) => b.punkte - a.punkte);
  return { abstand: vorn.passung - hinten.passung, ...groesster };
}

// Ziele zählen 4, der Rest 1 (ohne Ziele alles 2). Mit bekanntem Fach zählt das Fachranking mehr als der allgemeine Ruf.
export function startGewichte(ziele = [], bereiche = []) {
  const rest = ziele.length ? 1 : 2;
  const gewichte = { kosten: rest, renommee: bereiche.length ? 1 : rest, staerke: mitFachranking(bereiche).length ? rest + 1 : 0, karriere: 0, sprache: rest, standort: rest, fach: rest };
  return { ...gewichte, ...Object.fromEntries(ziele.map((k) => [k, 4])) };
}

export const istHsd = (hochschule = "") => /hochschule d(ü|ue)sseldorf|\bhsd\b/i.test(hochschule);
const schluessel = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Recherchierte Einträge ergänzen die vorhandenen Daten; vorhandene Zahlen bleiben.
export function zusammenfuehren(basis, recherche, profil) {
  const alle = new Map(
    basis.filter((u) => u.weg !== "Partner" || istHsd(profil.hochschule)).map((u) => [schluessel(u.name), u]),
  );
  for (const neu of recherche) {
    const key = schluessel(neu.name);
    const alt = alle.get(key);
    alle.set(key, alt
      ? { ...alt, fach: neu.fach, fachText: neu.fachText, quelle: neu.quelle }
      : { ...neu, recherchiert: true });
  }
  return [...alle.values()];
}
