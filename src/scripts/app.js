import hochschulen from "../../matching/hochschulen.json";
import { ABGLEICH_URL } from "../lib/abgleich.js";
import { BEREICHE, bereicheVon, erkenneZiele, mitFachranking } from "../lib/fokus.js";
import { leseModule, modulFit } from "../lib/modulhandbuch.js";
import { KRITERIEN, ranking, startGewichte, zusammenfuehren, istHsd, balken, unterschied, sprachnote, mitAnpassungen, mitRaengen } from "../lib/ranking.js";

const SPEICHER = "auslandssemestersuche";
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
// Alle Inhalte gehen als Text ins DOM, nie als HTML.
function el(tag, props = {}, ...kinder) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kinder.filter((k) => k !== null && k !== undefined && k !== false));
  return node;
}
// Geschütztes Leerzeichen, damit das Eurozeichen nie allein umbricht.
const euro = (v) => `${Math.round(v).toLocaleString("de-DE")} €`;
function link(url, text) {
  return /^https?:\/\//i.test(url ?? "") ? el("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: text }) : null;
}

const leer = () => ({
  profil: { hochschule: "", studiengang: "", fokus: "", abschluss: "Bachelor", semester: "Sommersemester", jahr: new Date().getFullYear() + 1, budget: "", bafoeg: "unsicher", promos: false, stipendium: "", zertifikat: "keins", sprachen: [], regionen: [], weg: "beides", ziele: [], wunsch: "" },
  gewichte: startGewichte(),
  module: [],
  recherche: [],
  agreements: {},
  anpassungen: {},
  kurse: {}, // je Hochschule und Modul der selbst gefundene Kurs
});
let state = leer();
// localStorage kann fehlen (privates Fenster); dann gilt der Stand nur für diesen Besuch.
try { state = { ...state, ...JSON.parse(localStorage.getItem(SPEICHER)) }; } catch {}
// Ältere Stände kennen neue Felder und Kriterien noch nicht.
state.profil = { ...leer().profil, ...state.profil };
state.gewichte = { ...startGewichte(state.profil.ziele, bereicheVon(state.profil)), ...state.gewichte };
const speichern = () => { try { localStorage.setItem(SPEICHER, JSON.stringify(state)); } catch {} };

let basis = [];
let ki = false;

async function api(pfad, body) {
  const antwort = await fetch(pfad, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    .catch(() => { throw new Error("Der Server ist nicht erreichbar."); });
  const daten = await antwort.json().catch(() => ({}));
  if (!antwort.ok) throw new Error(daten.fehler ?? "Die Anfrage ist fehlgeschlagen.");
  return daten;
}

// Knopf sperren, Status anzeigen, Fehler melden.
async function mitStatus(knopf, status, text, arbeit) {
  knopf.disabled = true;
  status.classList.remove("fehler");
  status.textContent = text;
  try {
    status.textContent = (await arbeit()) ?? "";
  } catch (error) {
    status.classList.add("fehler");
    status.textContent = error.message;
  } finally {
    knopf.disabled = false;
  }
}

/* Angaben */
const form = $("#profil");
function formularFuellen() {
  for (const [name, wert] of Object.entries(state.profil)) {
    for (const feld of $$(`[name="${name}"]`, form)) {
      if (feld.type !== "checkbox") feld.value = wert;
      else feld.checked = Array.isArray(wert) ? wert.includes(feld.value) : Boolean(wert);
    }
  }
}
function profilUebernehmen(neu) {
  const stand = () => JSON.stringify([state.profil.ziele, bereicheVon(state.profil)]);
  const vorher = stand();
  state.profil = { ...state.profil, ...neu };
  // Neue Ziele oder ein neues Fach setzen die Regler neu; danach gelten wieder die eigenen Einstellungen.
  if (stand() !== vorher) {
    state.gewichte = startGewichte(state.profil.ziele, bereicheVon(state.profil));
    baueRegler();
  }
  speichern();
  zeigeReise();
  zeigeFokus();
  zeigeBestand();
  zeigeZeilen();
}
// Eckdaten im Kopf, nur was schon eingetragen ist.
function zeigeReise() {
  const p = state.profil;
  const daten = [["Ab", p.hochschule], ["Budget", Number(p.budget) > 0 && euro(Number(p.budget))]]
    .filter(([, wert]) => wert);
  $("#reise").replaceChildren(...daten.map(([name, wert]) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: wert }))));
  $("#reise").hidden = !daten.length;
}
const namen = (bereiche) => bereiche.map((b) => BEREICHE[b]).join(", ");
// Die Auswahl zeigt, was aus Studiengang und Freitext erkannt wurde.
function zeigeFokus() {
  const erkannt = bereicheVon({ ...state.profil, fokus: "" });
  $("[name=fokus] option", form).textContent = erkannt.length ? `Erkannt: ${namen(erkannt)}` : "Automatisch, noch kein Fach erkannt";
}
$("#verstehen").addEventListener("click", () => mitStatus($("#verstehen"), $("#verstanden"), "Dein Text wird gelesen …", async () => {
  const text = state.profil.wunsch.trim();
  if (!text) throw new Error("Schreib zuerst in das Feld, was dir wichtig ist.");
  // Modell und Stichwörter zusammen übersehen am wenigsten (matching/README.md); ohne den Dienst bleiben die Stichwörter.
  const antwort = ABGLEICH_URL && await api(`${ABGLEICH_URL}fokus`, { text }).catch(() => null);
  const erkannt = [...erkenneZiele(text), ...(antwort?.ziele ?? [])];
  const ziele = Object.keys(KRITERIEN).filter((k) => erkannt.includes(k));
  if (!ziele.length) return "Darin war kein Ziel zu erkennen. Setz die Häkchen selbst.";
  profilUebernehmen({ ziele });
  formularFuellen();
  return `Wichtig gesetzt: ${ziele.map((k) => KURZ[k]).join(", ")}. Stimmt das nicht, ändere die Häkchen.`;
}));
form.addEventListener("input", () => {
  const daten = new FormData(form);
  const neu = Object.fromEntries(daten);
  for (const name of ["sprachen", "regionen", "ziele"]) neu[name] = daten.getAll(name);
  neu.promos = daten.has("promos");
  profilUebernehmen(neu);
});
form.addEventListener("submit", (e) => e.preventDefault());

/* Module, im Fenster der Hochschule */
function zeigeModule() {
  if (vorschauUni) zeigeVorschau();
  const liste = $("#module");
  if (!state.module.length) return liste.replaceChildren(el("li", { className: "neben", textContent: "Noch keine Module" }));
  liste.replaceChildren(...state.module.map((m, i) => {
    const haken = el("input", { type: "checkbox", checked: Boolean(m.gewaehlt) });
    haken.addEventListener("change", () => { m.gewaehlt = haken.checked; state.agreements = {}; speichern(); zeigeVorschau(); });
    const weg = el("button", { type: "button", textContent: "Entfernen", ariaLabel: `${m.name} entfernen` });
    weg.addEventListener("click", () => { state.module.splice(i, 1); state.agreements = {}; speichern(); zeigeModule(); });
    // Der Inhalt bleibt für die Kurssuche gespeichert, ist für die Liste aber zu lang.
    const angaben = [m.ects && `${m.ects} ECTS`, m.semester && `Semester ${m.semester}`].filter(Boolean).join(", ");
    return el("li", {}, el("label", { className: "wahl" }, haken, el("span", {}, m.name, el("small", { textContent: angaben }))), weg);
  }));
}
$("#modulform").addEventListener("submit", (e) => {
  e.preventDefault();
  const daten = new FormData(e.target);
  const name = daten.get("name").trim();
  if (!name) return;
  state.module.push({ name, ects: Number(daten.get("ects")) || undefined, gewaehlt: true });
  state.agreements = {};
  speichern();
  zeigeModule();
  e.target.reset();
});
$("#pdf").addEventListener("change", (e) => {
  const datei = e.target.files[0];
  if (!datei) return;
  mitStatus(e.target, $("#pdf-status"), "Modulhandbuch wird gelesen …", async () => {
    if (datei.size > 20 * 1024 * 1024) throw new Error("Die Datei ist größer als 20 MB.");
    // Das PDF bleibt im Browser; pdf.js wird erst hier geladen.
    // Fehlt der Server oder gibt es seit dem Laden eine neue Version, schlägt das Nachladen fehl.
    const [pdfjs, { default: worker }] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")])
      .catch(() => { throw new Error("Der PDF-Leser konnte nicht geladen werden. Lade die Seite neu und versuch es noch einmal."); });
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()), isEvalSupported: false }).promise
      .catch(() => { throw new Error("Die Datei ließ sich nicht als PDF lesen."); });
    let text = "";
    for (let nr = 1; nr <= pdf.numPages; nr++) {
      const inhalt = await (await pdf.getPage(nr)).getTextContent();
      text += inhalt.items.map((t) => t.str + (t.hasEOL ? "\n" : "")).join("") + "\n";
    }
    const gefunden = leseModule(text);
    if (!gefunden.length) throw new Error("Im PDF wurden keine Module erkannt. Trag sie oben selbst ein.");
    state.module = gefunden.map((m) => ({ ...m, gewaehlt: false }));
    state.agreements = {};
    speichern();
    zeigeModule();
    return `Gefundene Module: ${state.module.length}. Prüfe die Liste und wähle aus, welche du ersetzen willst.`;
  });
});

/* Recherche */
const alleUnis = () => mitAnpassungen(zusammenfuehren(basis, state.recherche, state.profil), state.anpassungen);
function zeigeBestand() {
  const partner = istHsd(state.profil.hochschule)
    ? " Darin sind die Partnerhochschulen des Fachbereichs Medien der HSD."
    : " Partnerhochschulen deiner Hochschule fehlen noch, solange nicht recherchiert wurde.";
  $("#bestand").textContent = `${alleUnis().length} Hochschulen sind schon vorhanden, davon ${state.recherche.length} Treffer aus deiner Recherche.${partner}`;
}
$("#suchen").addEventListener("click", () => {
  mitStatus($("#suchen"), $("#such-status"), "Recherche läuft. Bitte lass die Seite offen …", async () => {
    const { hochschulen } = await api("/api/research", { profile: state.profil, modules: state.module.filter((m) => m.gewaehlt) });
    state.recherche = hochschulen.filter((h) => h.name && /^https?:\/\//i.test(h.quelle));
    speichern();
    formulare.clear(); // die hinterlegten Kosten können jetzt andere sein
    zeigeBestand();
    zeigeZeilen();
    return `Gefundene Hochschulen mit Quelle: ${state.recherche.length}`;
  });
});

/* Ranking und Tabelle */
function baueRegler() {
  $("#regler").replaceChildren(...Object.entries(KRITERIEN).map(([key, name]) => {
    const wert = el("output", { textContent: state.gewichte[key] });
    const regler = el("input", { type: "range", min: 0, max: 5, step: 1, value: state.gewichte[key] });
    regler.addEventListener("input", () => {
      state.gewichte[key] = Number(regler.value);
      wert.textContent = regler.value;
    });
    // Neu sortiert wird beim Loslassen, damit die Zeilen einmal ruhig an ihren Platz gleiten.
    regler.addEventListener("change", () => { speichern(); sanft(zeigeZeilen); });
    return el("label", { className: "regler" }, el("span", { textContent: name }), regler, wert);
  }));
}

let globus = null;
// Am Handy teilen sich Liste und Globus den Platz, sonst stehen sie nebeneinander.
function setzeAnsicht(ansicht) {
  document.body.dataset.ansicht = ansicht;
  $$("button[data-ansicht]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ansicht === ansicht)));
}
$$("button[data-ansicht]").forEach((knopf) => knopf.addEventListener("click", () => setzeAnsicht(knopf.dataset.ansicht)));
$("#ziel-oeffnen").addEventListener("click", (e) => {
  setzeAnsicht("liste");
  const details = $$(".eintrag").find((z) => z.dataset.name === e.currentTarget.dataset.name)?.firstElementChild;
  if (!details) return;
  details.open = true;
  $("summary", details).focus({ preventScroll: true });
  details.scrollIntoView({ block: "start" });
});
// Am Handy verdecken die Angaben sonst die Liste; beim ersten Besuch bleiben sie offen.
if (matchMedia("(max-width: 1080px)").matches && JSON.stringify(state.profil) !== JSON.stringify(leer().profil)) $("#antworten").open = false;
function sanft(neuZeichnen) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return neuZeichnen();
  document.startViewTransition(neuZeichnen);
}

const KURZ = { kosten: "Kosten", renommee: "Renommee", staerke: "Fachstärke", karriere: "Karriere", sprache: "Sprache", standort: "Standort", fach: "Kurse" };

// Jeder Betrag sieht gleich aus: Eigenanteil, Balken mit Budgetmarke, Abstand zum Budget.
function kostenBlock(k, skala) {
  if (!k) return el("span", { className: "kosten neben", textContent: "Kosten unbekannt" });
  const b = balken(k, Number(state.profil.budget), skala);
  const stueck = (klasse, stil, wert) => {
    const teil = el("span", { className: klasse });
    teil.style[stil] = `${wert}%`;
    return teil;
  };
  return el("span", { className: "kosten" },
    el("strong", { className: "zahl", textContent: euro(k.netto) }),
    el("span", { className: "balken", ariaHidden: "true" },
      stueck("anteil", "width", b.anteil), stueck("foerderung", "width", b.foerderung),
      b.marke !== null && stueck("marke", "left", b.marke)),
    b.abstand !== null && el("small", {
      className: b.abstand < 0 ? "fehler" : "",
      textContent: b.abstand === 0 ? "Genau im Budget" : `${euro(Math.abs(b.abstand))} ${b.abstand < 0 ? "über" : "unter"} Budget`,
    }));
}
// Paare aus Name und Wert; leere Werte fallen weg.
const paare = (klasse, liste) => el("dl", { className: klasse }, ...liste.filter(([, wert]) => wert).map(([name, wert]) =>
  el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: wert }))));
function rechnung(k, uni) {
  if (!k) return null;
  const eigen = (feld) => (feld in (state.anpassungen[uni.name] ?? {}) ? ", von dir" : "");
  const betrag = (v) => v && `${v < 0 ? "− " : ""}${euro(Math.abs(v))}`;
  return paare("rechnung", [[`Studiengebühr${eigen("gebuehr")}`, euro(k.gebuehr)], [`Leben (${k.monate} Monate)${eigen("leben")}`, euro(k.leben)], [`Flug${eigen("flug")}`, euro(k.flug)],
    ["Gesamt", euro(k.brutto)], ["Erasmus+", betrag(-k.erasmus)], ["PROMOS", betrag(-k.promos)], ["Auslands-BAföG", betrag(-k.bafoeg)], ["Weitere Förderung", betrag(-k.weitere)],
    ["Dein Anteil", euro(k.netto)]]);
}

// Eigene Annahmen je Hochschule, live gerechnet. Das Formular bleibt beim Neuzeichnen dasselbe Element, sonst ginge die Eingabe verloren.
const KOSTENFELDER = { gebuehr: "Studiengebühr", leben: "Leben pro Monat", flug: "Flug" };
const formulare = new Map();
function kostenForm(uni) {
  if (!formulare.has(uni.name)) formulare.set(uni.name, baueKostenForm(uni.name, uni, uni.original ?? uni));
  const formular = formulare.get(uni.name);
  $("button", formular).hidden = !uni.original;
  return formular;
}
function baueKostenForm(name, werte, original) {
  const felder = Object.keys(KOSTENFELDER).map((feld) => el("input", { name: feld, type: "number", min: 0, step: "any", inputMode: "decimal", value: werte[feld] ?? "", placeholder: original[feld] ?? "unbekannt" }));
  const zurueck = el("button", { type: "button", textContent: "Zurücksetzen", ariaLabel: `Kosten für ${name} zurücksetzen` });
  const formular = el("form", { className: "anpassen" },
    el("fieldset", {}, el("legend", { textContent: "Kosten selbst anpassen (Euro)" }),
      el("div", { className: "felder" }, ...felder.map((feld) => el("label", {}, KOSTENFELDER[feld.name], feld,
        el("small", { textContent: original[feld.name] == null ? "nicht hinterlegt" : `hinterlegt: ${euro(original[feld.name])}` })))),
      el("p", { className: "taten" }, zurueck)));
  formular.addEventListener("input", () => {
    // Leer, ungültig oder unverändert heißt: der hinterlegte Wert gilt.
    const eigene = Object.fromEntries(felder.map((feld) => [feld.name, feld.valueAsNumber])
      .filter(([feld, wert]) => wert >= 0 && wert !== original[feld]));
    if (Object.keys(eigene).length) state.anpassungen[name] = eigene;
    else delete state.anpassungen[name];
    speichern();
    zeigeZeilen();
  });
  formular.addEventListener("submit", (e) => e.preventDefault());
  zurueck.addEventListener("click", () => {
    felder.forEach((feld) => { feld.value = original[feld.name] ?? ""; });
    felder[0].focus({ preventScroll: true });
    formular.dispatchEvent(new Event("input"));
  });
  return formular;
}

/* Rechenweg: was die Antworten bewirken und wie ein Platz zustande kommt */
const komma = (v) => v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ausgeblendet = (uni, p) => (p.regionen.length > 0 && !p.regionen.includes(uni.region)) || (p.weg !== "beides" && p.weg !== uni.weg);

function zeigeWirkung(alle) {
  const p = state.profil;
  const bereiche = bereicheVon(p), mitListe = mitFachranking(bereiche);
  const start = startGewichte(p.ziele, bereiche);
  const angepasst = Object.keys(KRITERIEN).some((k) => state.gewichte[k] !== start[k]);
  const weg = alle.filter(({ uni }) => ausgeblendet(uni, p)).length;
  const angepasste = alle.filter(({ uni }) => uni.original).map(({ uni }) => uni.name);
  const zeilen = [
    ["Deine Ziele", (p.ziele.length ? `${p.ziele.map((k) => KRITERIEN[k]).join(", ")}: Gewicht 4, alles andere 1.` : "Keine gewählt, deshalb startet fast jedes Kriterium mit Gewicht 2. Karriere zählt nur, wenn du sie auswählst.")
      + (angepasst ? " Danach hast du die Regler verändert; es gelten die Regler." : "")],
    ["Dein Fach", !bereiche.length ? "Noch keins erkannt. Mit Studiengang oder Fokus zählt auch, wie stark eine Hochschule in deinem Fach ist."
      : mitListe.length ? `${namen(mitListe)}: Die Fachstärke zählt mit, der allgemeine Ruf dafür weniger.`
      : `Für ${namen(bereiche)} gibt es kein offenes Fachranking. Der allgemeine Ruf zählt deshalb weniger.`],
    ["Heimathochschule", istHsd(p.hochschule) ? "Die Partnerhochschulen des Fachbereichs Medien der HSD sind dabei."
      : "Die hinterlegten Partnerhochschulen gehören zur HSD und fehlen deshalb bei dir."],
    ["Auslands-BAföG", p.bafoeg === "ja" ? "Senkt deinen Anteil: Gebühren bis 5.600 € plus Reisepauschale (250 € in Europa, sonst 500 €)." : "Nicht eingerechnet, weil du nicht „Ja“ gewählt hast."],
    ["PROMOS", p.promos ? "Senkt deinen Anteil um den Fördersatz des Landes, wo es kein Erasmus+ gibt." : "Nicht eingerechnet."],
    ["Weitere Förderung", Number(p.stipendium) > 0 ? `Senkt deinen Anteil bei jeder Hochschule um ${euro(Number(p.stipendium))}.` : "Nichts eingetragen."],
    ["Eigene Kosten", angepasste.length ? `Selbst angepasst bei: ${angepasste.join(", ")}. Dort gelten deine Beträge.` : "Keine. Du kannst Gebühr, Leben und Flug bei jeder Hochschule in der Liste ändern."],
    ["Regionen und Weg", `${!weg ? "Alle Hochschulen passen zu deiner Auswahl." : `${weg} ${weg === 1 ? "Hochschule ist" : "Hochschulen sind"} ausgeblendet, weil sie nicht zu deiner Auswahl passen.`} Punkte ändern sich dadurch nicht.`],
    ["Budget", "Ändert keine Punkte. Es setzt die Marke im Balken und wirkt über den Filter „Nur im Budget“."],
    ["Ohne Einfluss auf die Punkte", import.meta.env.PUBLIC_OHNE_KI ? "Dein Modul-Fit." : "Dein Modul-Fit und die Angaben für die KI-Suche."],
  ];
  $("#wirkung").replaceChildren(...zeilen.map(([name, wert]) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: wert }))));
}

// Die Angabe, aus der der Wert eines Kriteriums entsteht.
function angabe(k, uni, kosten) {
  if (k === "kosten") return kosten ? `${euro(kosten.netto)} Eigenanteil` : "Kosten unbekannt";
  const spanne = ([platz, von, bis]) => `${platz} (wahrscheinlich ${von} bis ${bis})`;
  if (k === "renommee" && uni.rang) return `Konsensrang ${spanne(uni.rang)}, aus ${uni.rang[3]} ${uni.rang[3] === 1 ? "Ranking" : "Rankings"}${uni.theHinweis ? `, ${uni.theHinweis}` : ""}`;
  if (k === "renommee" && uni.rang === null) return uni.theHinweis || "in keinem der 7 Rankings";
  if (k === "staerke") {
    const bereiche = mitFachranking(bereicheVon(state.profil));
    if (!bereiche.length) return "Studiengang oder Fokus fehlt";
    return bereiche.map((b) => `${BEREICHE[b]}: ${uni.faecher?.[b] ? `Platz ${spanne(uni.faecher[b])}${uni.faecher[b][3] ? "" : ", geschätzt"}` : "kein Rang"}`).join("; ");
  }
  if (k === "karriere") return uni.karriere ? `CWUR-Karriererang ${uni.karriere}` : "kein CWUR-Karriererang";
  if (k === "renommee") return /\d/.test(uni.the ?? "") ? `THE-Rang ${uni.the}${uni.theHinweis ? `, ${uni.theHinweis}` : ""}` : uni.theHinweis || (uni.the ? "nicht gerankt" : "THE-Rang unbekannt");
  if (k === "sprache") return `${uni.nachweis || "Nachweis unbekannt"}${sprachnote(uni) ? `, Aufwand ${komma(sprachnote(uni))}` : ""}`;
  if (k === "standort") return uni.standort ? `Note ${komma(uni.standort)}, geschätzt` : "keine Note";
  return uni.fach == null ? "noch nicht recherchiert" : `${uni.fach} % passende Kurse, recherchiert`;
}

// Vergleich mit dem Platz davor, bei Platz 1 mit Platz 2.
function platzText(sichtbar, i) {
  if (sichtbar.length < 2) return "";
  const nr = i || 2, andere = sichtbar[nr - 1], name = `Platz ${nr} (${andere.uni.name})`;
  const u = i ? unterschied(andere, sichtbar[i]) : unterschied(sichtbar[0], andere);
  if (!u) return `Gleiche Passung wie ${name}; hier entscheidet das Alphabet.`;
  const punkte = `${u.abstand} ${u.abstand === 1 ? "Punkt" : "Punkte"}`;
  return `${i ? `${name} liegt insgesamt ${punkte} vor dieser Hochschule` : `Insgesamt ${punkte} vor ${name}`}. Der größte Vorteil liegt bei ${KURZ[u.k]}: ${komma(u.punkte)} Punkte mehr.`;
}

function rechenweg(sichtbar, i, platzGesamt) {
  const { uni, kosten, passung, beitraege } = sichtbar[i];
  const zelle = (text) => el("td", { textContent: text });
  const spalte = (text) => el("th", { scope: "col", textContent: text });
  return el("div", { className: "weg" },
    el("table", {},
      el("caption", { textContent: `So kommt Platz ${i + 1} zustande` }),
      el("thead", {}, el("tr", {}, spalte("Kriterium"), spalte("Wert"), spalte("Gewicht"), spalte("Punkte"))),
      el("tbody", {}, ...beitraege.filter(({ anteil }) => anteil).map(({ k, wert, anteil, punkte }) => el("tr", {},
        el("th", { scope: "row" }, KRITERIEN[k], el("small", { textContent: angabe(k, uni, kosten) + (wert === null ? ", zählt neutral" : "") })),
        zelle(String(Math.round((wert ?? 0.5) * 100))), zelle(`${Math.round(anteil * 100)} %`), zelle(komma(punkte))))),
      el("tfoot", {}, el("tr", {}, el("th", { scope: "row", colSpan: 3, textContent: "Passung, gerundet" }), zelle(String(passung))))),
    el("p", { textContent: [platzText(sichtbar, i), platzGesamt !== i + 1 && `Ohne Filter und Suche wäre es Platz ${platzGesamt}.`].filter(Boolean).join(" ") }));
}

function leereListe(ohnePartner) {
  const knopf = el("button", { type: "button", textContent: "Alle Hochschulen zeigen" });
  knopf.addEventListener("click", () => {
    $("#f-budget").checked = false;
    $("#f-text").value = "";
    profilUebernehmen({ regionen: [], weg: "beides" });
    formularFuellen();
    $("#h-ranking").focus({ preventScroll: true });
  });
  return el("li", { className: "leer" },
    el("p", { textContent: ohnePartner ? "Für deine Heimathochschule sind keine Partnerhochschulen hinterlegt. Als Free Mover kannst du dich trotzdem bewerben."
      : "Mit diesen Filtern passt keine Hochschule. Lockere Budget, Regionen oder Suche, oder lass dir alle zeigen." }), knopf);
}

function zeigeZeilen() {
  const p = state.profil;
  const budget = Number(p.budget);
  const suche = $("#f-text").value.trim().toLowerCase();
  const alle = ranking(alleUnis(), p, state.gewichte);
  // Wer gerade Kosten eintippt, behält Zeile, Fokus und Bildschirmposition, auch wenn sich der Platz ändert.
  const feld = document.activeElement?.closest(".anpassen") && document.activeElement;
  const bearbeitet = feld && feld.closest(".eintrag").dataset.name;
  const hoehe = feld && feld.getBoundingClientRect().top;
  const sichtbar = alle.filter(({ uni, kosten }) => uni.name === bearbeitet || (
    !ausgeblendet(uni, p) &&
    (!$("#f-budget").checked || !(budget > 0) || (kosten && kosten.netto <= budget)) &&
    `${uni.name} ${uni.stadt} ${uni.land}`.toLowerCase().includes(suche)));
  globus?.zeige(sichtbar, p);
  zeigeWirkung(alle);
  $("#anzahl").textContent = `${sichtbar.length} von ${alle.length} Hochschulen nach Passung` + (p.abschluss === "Master" ? ". Achtung: Die vorhandenen Daten gelten für den Bachelor." : "");
  $("#l-marke").hidden = !(budget > 0);

  // Was den meisten fehlt, steht einmal oben; in der Zeile nur die Ausnahmen.
  const luecken = Object.keys(KRITERIEN)
    .map((k) => [k, sichtbar.filter((z) => z.unbekannt.includes(k)).length])
    .filter(([, anzahl]) => anzahl > sichtbar.length / 2);
  $("#fehlt").textContent = luecken.length
    ? `Fehlende Angaben zählen neutral: ${luecken.map(([k, anzahl]) => `${KRITERIEN[k]} bei ${anzahl} von ${sichtbar.length}`).join(", ")}`
    : "";
  // Ein Maßstab für alle Zeilen, damit sich die Balken vergleichen lassen.
  const skala = Math.max(1, budget || 0, ...alle.map((z) => z.kosten?.brutto ?? 0));

  // Aufgeklappte Rechnungen bleiben beim Neuzeichnen offen.
  const offen = new Set($$("#zeilen details[open]").map((d) => d.closest(".eintrag").dataset.name));
  const platz = new Map(alle.map((z, i) => [z, i + 1]));
  $("#zeilen").replaceChildren(...sichtbar.map((zeile, i) => {
    const { uni, kosten, passung } = zeile;
    const knopf = el("button", { type: "button", className: "fit", textContent: "Modul-Fit prüfen", ariaLabel: `Modul-Fit prüfen für ${uni.name}` });
    knopf.addEventListener("click", () => oeffneVorschau(uni));
    const partner = uni.weg === "Partner";
    const kopf = el("summary", {},
      el("span", { className: "nr", textContent: String(i + 1) }),
      el("span", { className: "wer" },
        el("strong", { className: "name", textContent: uni.name }),
        el("small", { textContent: `${uni.stadt}, ${uni.land} · ${partner ? "Partnerhochschule" : uni.weg}${uni.recherchiert ? ", recherchiert (ungeprüft)" : ""}${uni.original ? ", Kosten angepasst" : ""}` })),
      kostenBlock(kosten, skala),
      el("span", { className: "pass" }, el("strong", { textContent: String(passung) }), el("small", { textContent: "Passung" })));
    kopf.addEventListener("click", () => globus?.waehle(uni.name));
    const eintrag = el("li", { className: "eintrag" }, el("details", {}, kopf,
      el("div", { className: "mehr" },
        rechenweg(sichtbar, i, platz.get(zeile)),
        rechnung(kosten, uni),
        el("div", {},
          paare("fakten", [["Unterricht", uni.sprache], ["Modul-Fit", fitText(uni)]]),
          uni.notiz && el("p", { textContent: uni.notiz }),
          uni.fachText && el("p", { textContent: uni.fachText }),
          el("p", { className: "taten" }, knopf, link(uni.quelle, "Quelle"))),
        kostenForm(uni))));
    eintrag.dataset.name = uni.name;
    eintrag.style.viewTransitionName = `u-${CSS.escape(uni.name)}`;
    if (offen.has(uni.name) && $("details", eintrag)) $("details", eintrag).open = true;
    return eintrag;
  }));
  if (!sichtbar.length && alle.length) $("#zeilen").append(leereListe(p.weg === "Partner" && !alle.some(({ uni }) => uni.weg === "Partner")));
  if (feld) {
    feld.focus({ preventScroll: true });
    scrollBy({ top: feld.getBoundingClientRect().top - hoehe, behavior: "instant" });
  }
}
$("#f-budget").addEventListener("change", () => sanft(zeigeZeilen));
$("#f-text").addEventListener("input", zeigeZeilen);
$("#neu").addEventListener("click", () => {
  if (!confirm("Profil, Module, Recherche und eigene Kosten wirklich löschen?")) return;
  try { localStorage.removeItem(SPEICHER); } catch {}
  location.reload();
});

/* Modul-Fit: Kurse der Hochschule zu den eigenen Modulen */
let vorschauUni;
const gewaehlteModule = () => state.module.filter((m) => m.gewaehlt);
// Stand als Satz; leer, solange noch kein Kurs eingetragen ist.
function fitText(uni) {
  const fit = modulFit(gewaehlteModule(), state.kurse[uni.name]);
  return fit.gefunden ? `${fit.gefunden} von ${fit.module} Modulen, ${fit.abgedeckt.toLocaleString("de-DE")} von ${fit.noetig.toLocaleString("de-DE")} ECTS` : "";
}
function zeigeStand() {
  $("#v-stand").textContent = fitText(vorschauUni) || "Noch kein Kurs eingetragen";
}
function kursFelder(m) {
  const kurse = (state.kurse[vorschauUni.name] ??= {});
  const eintrag = kurse[m.name] ?? {};
  const kurs = el("input", { value: eintrag.kurs ?? "", maxLength: 200 });
  const ects = el("input", { type: "number", min: 0, step: "any", inputMode: "decimal", value: eintrag.ects ?? "" });
  const felder = el("div", { className: "kurs" }, el("label", {}, "Kurs dort", kurs), el("label", {}, "ECTS", ects));
  felder.addEventListener("input", () => {
    kurse[m.name] = { kurs: kurs.value, ects: ects.valueAsNumber > 0 ? ects.valueAsNumber : undefined };
    speichern();
    zeigeStand();
  });
  return felder;
}
// Vorschläge aus dem Kursverzeichnis; übertragen wird nur auf Klick und nur dieses Modul.
function kursVorschlaege(m, felder) {
  const knopf = el("button", { type: "button", textContent: "Kurse vorschlagen", ariaLabel: `Kurse vorschlagen für ${m.name}` });
  const status = el("p", { className: "status", role: "status" });
  const liste = el("ul", { className: "vorschlaege" });
  const uni = vorschauUni.name;
  knopf.addEventListener("click", () => mitStatus(knopf, status, "Vergleicht das Modul mit dem Kursverzeichnis …", async () => {
    liste.replaceChildren();
    const { kurse } = await api(ABGLEICH_URL, { uni, modul: { name: m.name, inhalt: m.inhalt } });
    liste.replaceChildren(...kurse.map((k) => {
      const name = `${k.code} ${k.titel}`;
      const nimm = el("button", { type: "button", textContent: "Übernehmen", ariaLabel: `${name} übernehmen` });
      nimm.addEventListener("click", () => {
        const feld = $("input", felder);
        feld.value = name;
        feld.dispatchEvent(new Event("input", { bubbles: true }));
        feld.focus();
      });
      return el("li", {}, link(k.url, name), nimm);
    }));
    // Unter 0 hält das Modell "passt nicht" für wahrscheinlicher.
    return (kurse.some((k) => k.punkte > 0) ? "Automatisch gefunden, der ähnlichste Kurs zuerst." : "Wahrscheinlich passt hier kein Kurs. Am ähnlichsten sind diese.") + " Prüfe Inhalt, Niveau und ECTS selbst.";
  }));
  return el("div", { className: "vorschlagen" }, knopf, status, liste);
}
function zeigeVorschau() {
  const gewaehlt = gewaehlteModule();
  const ergebnis = state.agreements[vorschauUni.name];
  $("#v-suchen").hidden = !gewaehlt.length;
  $("#v-ki-aus").hidden = ki || !gewaehlt.length;
  if (!gewaehlt.length) return $("#v-inhalt").replaceChildren(el("p", { textContent: "Trag oben mindestens ein Modul ein und hake es an." }));
  const zeilen = gewaehlt.map((m) => {
    const felder = kursFelder(m);
    const treffer = ergebnis?.zuordnungen.filter((z) => z.modul === m.name && z.kurs) ?? [];
    return el("li", {},
      el("strong", { textContent: m.name + (m.ects ? ` (${m.ects} ECTS)` : "") }),
      ...treffer.map((z) => el("p", {}, `Vorschlag der KI: ${z.kurs}${z.ects ? ` (${z.ects} ECTS) ` : " "}`, link(z.url, "Quelle"), z.begruendung && el("small", { textContent: z.begruendung }))),
      ergebnis && !treffer.length && el("p", { className: "neben", textContent: "Die KI hat keinen passenden Kurs gefunden." }),
      felder,
      ABGLEICH_URL && hochschulen[vorschauUni.name] && kursVorschlaege(m, felder));
  });
  $("#v-inhalt").replaceChildren(
    el("p", { id: "v-stand", role: "status" }),
    el("p", {}, link(`https://duckduckgo.com/?q=${encodeURIComponent(`${vorschauUni.name} course catalogue exchange students`)}`, "Kursverzeichnis im Web suchen")),
    el("ul", { className: "zuordnung" }, ...zeilen),
    ergebnis?.hinweis ? el("p", { textContent: ergebnis.hinweis }) : "");
  zeigeStand();
}
function oeffneVorschau(uni) {
  vorschauUni = uni;
  $("#v-titel").textContent = uni.name;
  $("#v-status").textContent = $("#pdf-status").textContent = "";
  $("#module-bereich").open = !gewaehlteModule().length;
  zeigeVorschau();
  $("#vorschau").showModal();
}
// Der Fit steht auch in der Liste; der Fokus geht zurück auf den Knopf, der das Fenster geöffnet hat.
$("#vorschau").addEventListener("close", () => {
  zeigeZeilen();
  $$(".eintrag").find((z) => z.dataset.name === vorschauUni.name)?.querySelector(".fit").focus({ preventScroll: true });
});
$("#v-suchen").addEventListener("click", () => {
  const uni = vorschauUni;
  mitStatus($("#v-suchen"), $("#v-status"), "Die KI durchsucht das Kursangebot. Das dauert ein paar Minuten …", async () => {
    state.agreements[uni.name] = await api("/api/agreement", { profile: state.profil, modules: state.module.filter((m) => m.gewaehlt), uni });
    speichern();
    if (vorschauUni === uni) zeigeVorschau();
  });
});

/* Start */
formularFuellen();
zeigeReise();
zeigeFokus();
zeigeModule();
try {
  const lade = async (url) => {
    const antwort = await fetch(url);
    if (!antwort.ok) throw new Error(url);
    return antwort.json();
  };
  // Auf GitHub Pages gibt es keine API.
  let raenge;
  [basis, raenge, { ki }] = await Promise.all([lade("unis.json"), lade("raenge.json"), import.meta.env.PUBLIC_OHNE_KI ? { ki: false } : lade("api/status")]);
  basis = mitRaengen(basis, raenge);
} catch {
  $("main").prepend(el("p", { className: "fehler", role: "alert", textContent: "Die Daten konnten nicht geladen werden. Läuft der Server?" }));
}
$$(".ki-aus").forEach((hinweis) => { hinweis.hidden = ki; });
$$("[data-ki]").forEach((knopf) => { knopf.disabled = !ki; });
baueRegler();
zeigeBestand();
zeigeZeilen();
// Der Globus lädt d3 und die Kartendaten erst, wenn die Seite schon bedienbar ist.
try {
  globus = await import("./globus.js").then((m) => m.baueGlobus($("#globus"), { euro }));
  zeigeZeilen();
} catch {
  $(".globus-hinweis").textContent = "Der Globus konnte nicht geladen werden. Das Ranking funktioniert weiter.";
}
