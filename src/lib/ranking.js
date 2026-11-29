// Kosten, Förderung und Ranking. Ohne DOM, damit es sich testen lässt.
export const KRITERIEN = {
  kosten: "Niedrige Kosten",
  renommee: "Renommee (THE-Rang)",
  sprache: "Wenig Sprachnachweis",
  standort: "Standort (Schätzung)",
  fach: "Passende Kurse",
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

export function kosten(uni, profil) {
  const monate = uni.monate ?? 5;
  const [gebuehr, leben, flug] = [zahl(uni.gebuehr), zahl(uni.leben), zahl(uni.flug)];
  if (gebuehr === null || leben === null || flug === null) return null;
  const erasmus = uni.weg === "Partner" ? (ERASMUS[uni.land] ?? 0) * monate : 0;
  const promos = !erasmus && profil.promos ? (PROMOS[uni.land] ?? 0) * monate : 0;
  // Auslands-BAföG: Gebühren bis 5.600 € plus Reisepauschale, nur mit Anspruch.
  const bafoeg = profil.bafoeg === "ja" ? Math.min(gebuehr, 5600) + (uni.region === "Europa" ? 250 : 500) : 0;
  const brutto = gebuehr + leben * monate + flug;
  return { monate, gebuehr, leben: leben * monate, flug, brutto, erasmus, promos, bafoeg, netto: Math.max(0, brutto - erasmus - promos - bafoeg) };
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

// Wert von 0 (schlecht) bis 1 (gut), null = unbekannt.
function renommee(uni) {
  if (!uni.the) return null;
  const rang = String(uni.the).match(/\d+/g)?.map(Number);
  if (!rang) return 0; // "–" = nicht gerankt
  const mitte = rang.reduce((a, b) => a + b) / rang.length;
  const abzug = /Hauptcampus|Extension|Stiftung/.test(uni.theHinweis ?? "") ? 0.15 : 0;
  return clamp(1 - Math.log(mitte) / Math.log(1500) - abzug);
}

export function werte(uni, profil) {
  const k = kosten(uni, profil);
  const note = uni.sprachnote ?? STUFEN[uni.stufe];
  return {
    kosten: k ? clamp(1 - k.netto / 20000) : null,
    renommee: renommee(uni),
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
      const punkte = summe ? Object.keys(KRITERIEN).reduce((s, k) => s + (gewichte[k] || 0) * (w[k] ?? 0.5), 0) / summe : 0;
      const staerken = Object.keys(KRITERIEN)
        .filter((k) => gewichte[k] > 0 && w[k] >= 0.6)
        .sort((a, b) => gewichte[b] * w[b] - gewichte[a] * w[a])
        .slice(0, 2);
      const unbekannt = Object.keys(KRITERIEN).filter((k) => gewichte[k] > 0 && w[k] === null);
      return { uni, kosten: kosten(uni, profil), passung: Math.round(punkte * 100), staerken, unbekannt };
    })
    .sort((a, b) => b.passung - a.passung || a.uni.name.localeCompare(b.uni.name, "de"));
}

export const startGewichte = (ziele = []) =>
  Object.fromEntries(Object.keys(KRITERIEN).map((k) => [k, ziele.length ? (ziele.includes(k) ? 4 : 1) : 2]));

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
