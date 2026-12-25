import { leseModule } from "../lib/modulhandbuch.js";
import { KRITERIEN, ranking, startGewichte, zusammenfuehren, istHsd, balken, unterschied, sprachnote, mitAnpassungen } from "../lib/ranking.js";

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
  schritt: 1,
  profil: { hochschule: "", studiengang: "", abschluss: "Bachelor", semester: "Sommersemester", jahr: new Date().getFullYear() + 1, budget: "", bafoeg: "unsicher", promos: false, stipendium: "", zertifikat: "keins", sprachen: [], regionen: [], weg: "beides", ziele: [], wunsch: "" },
  gewichte: startGewichte(),
  module: [],
  recherche: [],
  agreements: {},
  anpassungen: {},
});
let state = leer();
// localStorage kann fehlen (privates Fenster); dann gilt der Stand nur für diesen Besuch.
try { state = { ...state, ...JSON.parse(localStorage.getItem(SPEICHER)) }; } catch {}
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

/* Schritte */
function zeige(schritt, fokus = true) {
  state.schritt = schritt;
  speichern();
  document.body.dataset.schrittOffen = schritt;
  $$("[data-schritt]").forEach((s) => { s.hidden = Number(s.dataset.schritt) !== schritt; });
  $$("#schritte button").forEach((b) => {
    if (Number(b.dataset.ziel) === schritt) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  });
  if (schritt === 3) zeigeBestand();
  if (schritt === 4) zeigeRanking();
  if (fokus) { $(`[data-schritt="${schritt}"] h2`).focus({ preventScroll: true }); scrollTo(0, 0); }
}

/* Schritt 1: Fragen */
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
  const zieleVorher = String(state.profil.ziele);
  state.profil = { ...state.profil, ...neu };
  // Neue Ziele setzen die Regler neu; danach gelten wieder die eigenen Einstellungen.
  if (String(state.profil.ziele) !== zieleVorher) state.gewichte = startGewichte(state.profil.ziele);
  speichern();
  zeigeReise();
  zeigeZeilen(); // der Globus zeigt schon beim Ausfüllen, wer vorn liegt
}
// Eckdaten im Kopf, nur was schon eingetragen ist.
function zeigeReise() {
  const p = state.profil;
  const daten = [["Ab", p.hochschule], ["Semester", p.semester && `${p.semester} ${p.jahr ?? ""}`.trim()], ["Budget", Number(p.budget) > 0 && euro(Number(p.budget))]]
    .filter(([, wert]) => wert);
  $("#reise").replaceChildren(...daten.map(([name, wert]) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: wert }))));
  $("#reise").hidden = !daten.length;
}
form.addEventListener("input", () => {
  const daten = new FormData(form);
  const neu = Object.fromEntries(daten);
  for (const name of ["sprachen", "regionen", "ziele"]) neu[name] = daten.getAll(name);
  neu.promos = daten.has("promos");
  profilUebernehmen(neu);
});
form.addEventListener("submit", (e) => e.preventDefault());

/* Schritt 2: Modulhandbuch */
function zeigeModule() {
  const liste = $("#module");
  if (!state.module.length) return liste.replaceChildren(el("li", { className: "neben", textContent: "Noch keine Module" }));
  liste.replaceChildren(...state.module.map((m, i) => {
    const haken = el("input", { type: "checkbox", checked: Boolean(m.gewaehlt) });
    haken.addEventListener("change", () => { m.gewaehlt = haken.checked; state.agreements = {}; speichern(); });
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
    if (!gefunden.length) throw new Error("Im PDF wurden keine Module erkannt. Trag sie unten selbst ein.");
    state.module = gefunden.map((m) => ({ ...m, gewaehlt: false }));
    state.agreements = {};
    speichern();
    zeigeModule();
    return `Gefundene Module: ${state.module.length}. Prüfe die Liste und wähle aus, welche du ersetzen willst.`;
  });
});

/* Schritt 3: Recherche */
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
    zeigeBestand();
    return `Gefundene Hochschulen mit Quelle: ${state.recherche.length}`;
  });
});

/* Schritt 4: Ranking und Tabelle */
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
function zeigeRanking() { baueRegler(); zeigeZeilen(); }

let globus = null;
// Am Handy teilen sich Liste und Globus den Platz, sonst stehen sie nebeneinander.
function setzeAnsicht(ansicht) {
  document.body.dataset.ansicht = ansicht;
  $$("button[data-ansicht]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ansicht === ansicht)));
}
$$("button[data-ansicht]").forEach((knopf) => knopf.addEventListener("click", () => setzeAnsicht(knopf.dataset.ansicht)));
$("#ziel-oeffnen").addEventListener("click", (e) => {
  zeige(4, false);
  setzeAnsicht("liste");
  const details = $$(".eintrag").find((z) => z.dataset.name === e.currentTarget.dataset.name)?.firstElementChild;
  if (!details) return;
  details.open = true;
  $("summary", details).focus({ preventScroll: true });
  details.scrollIntoView({ block: "start" });
});
// Am Handy verdecken die Regler sonst den ganzen ersten Bildschirm.
if (matchMedia("(max-width: 1080px)").matches) $("#gewichtung").open = false;
function sanft(neuZeichnen) {
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return neuZeichnen();
  document.startViewTransition(neuZeichnen);
}

const KURZ = { kosten: "Kosten", renommee: "Renommee", sprache: "Sprache", standort: "Standort", fach: "Kurse" };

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

// Eigene Annahmen je Hochschule. Gerechnet wird beim Absenden, weil die Zeile dabei neu gebaut wird und den Platz wechseln kann.
const KOSTENFELDER = { gebuehr: "Studiengebühr", leben: "Leben pro Monat", flug: "Flug" };
function kostenForm(uni) {
  const original = uni.original ?? uni;
  const uebernehmen = (eigene) => {
    if (Object.keys(eigene).length) state.anpassungen[uni.name] = eigene;
    else delete state.anpassungen[uni.name];
    speichern();
    sanft(() => {
      zeigeZeilen();
      const zeile = $$(".eintrag").find((z) => z.dataset.name === uni.name);
      if (!zeile) return;
      $("summary", zeile).focus({ preventScroll: true });
      zeile.scrollIntoView({ block: "start" });
    });
  };
  const felder = Object.entries(KOSTENFELDER).map(([feld, name]) => el("label", {}, name,
    el("input", { name: feld, type: "number", min: 0, step: "any", inputMode: "decimal", value: uni[feld] ?? "", placeholder: original[feld] ?? "unbekannt" }),
    uni.original && uni[feld] !== original[feld] && el("small", { textContent: original[feld] == null ? "vorher unbekannt" : `hinterlegt: ${euro(original[feld])}` })));
  const zurueck = uni.original && el("button", { type: "button", textContent: "Zurücksetzen", ariaLabel: `Kosten für ${uni.name} zurücksetzen` });
  if (zurueck) zurueck.addEventListener("click", () => uebernehmen({}));
  const formular = el("form", { className: "anpassen" },
    el("fieldset", {}, el("legend", { textContent: "Kosten selbst anpassen (Euro)" }),
      el("div", { className: "felder" }, ...felder),
      el("p", { className: "taten" }, el("button", { type: "submit", textContent: "Neu berechnen" }), zurueck)));
  formular.addEventListener("submit", (e) => {
    e.preventDefault();
    // Leer oder unverändert heißt: der hinterlegte Wert gilt.
    uebernehmen(Object.fromEntries(Object.keys(KOSTENFELDER)
      .map((feld) => [feld, formular.elements[feld].valueAsNumber])
      .filter(([feld, wert]) => Number.isFinite(wert) && wert !== original[feld])));
  });
  return formular;
}

/* Rechenweg: was die Antworten bewirken und wie ein Platz zustande kommt */
const komma = (v) => v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ausgeblendet = (uni, p) => (p.regionen.length > 0 && !p.regionen.includes(uni.region)) || (p.weg !== "beides" && p.weg !== uni.weg);

function zeigeWirkung(alle) {
  const p = state.profil;
  const start = startGewichte(p.ziele);
  const angepasst = Object.keys(KRITERIEN).some((k) => state.gewichte[k] !== start[k]);
  const weg = alle.filter(({ uni }) => ausgeblendet(uni, p)).length;
  const angepasste = alle.filter(({ uni }) => uni.original).map(({ uni }) => uni.name);
  const zeilen = [
    ["Deine Ziele", (p.ziele.length ? `${p.ziele.map((k) => KRITERIEN[k]).join(", ")}: Gewicht 4, alles andere 1.` : "Keine gewählt, deshalb startet jedes Kriterium mit Gewicht 2.")
      + (angepasst ? " Danach hast du die Regler verändert; es gelten die Regler." : "")],
    ["Heimathochschule", istHsd(p.hochschule) ? "Die Partnerhochschulen des Fachbereichs Medien der HSD sind dabei."
      : "Die hinterlegten Partnerhochschulen gehören zur HSD und fehlen deshalb bei dir."],
    ["Auslands-BAföG", p.bafoeg === "ja" ? "Senkt deinen Anteil: Gebühren bis 5.600 € plus Reisepauschale (250 € in Europa, sonst 500 €)." : "Nicht eingerechnet, weil du nicht „Ja“ gewählt hast."],
    ["PROMOS", p.promos ? "Senkt deinen Anteil um den Fördersatz des Landes, wo es kein Erasmus+ gibt." : "Nicht eingerechnet."],
    ["Weitere Förderung", Number(p.stipendium) > 0 ? `Senkt deinen Anteil bei jeder Hochschule um ${euro(Number(p.stipendium))}.` : "Nichts eingetragen."],
    ["Eigene Kosten", angepasste.length ? `Selbst angepasst bei: ${angepasste.join(", ")}. Dort gelten deine Beträge.` : "Keine. Du kannst Gebühr, Leben und Flug bei jeder Hochschule in der Liste ändern."],
    ["Regionen und Weg", `${!weg ? "Alle Hochschulen passen zu deiner Auswahl." : `${weg} ${weg === 1 ? "Hochschule passt" : "Hochschulen passen"} nicht zu deiner Auswahl, ${$("#f-auswahl").checked ? "ausgeblendet" : "trotzdem gezeigt, weil der Filter aus ist"}.`} Punkte ändern sich dadurch nicht.`],
    ["Budget", "Ändert keine Punkte. Es setzt die Marke im Balken und wirkt über den Filter „Nur im Budget“."],
    ["Ohne Einfluss auf die Punkte", `Studiengang, Abschluss, Semester, Jahr, Englischnachweis, Unterrichtssprachen, dein Wunschtext und deine Module.${ki ? " Sie helfen nur bei der Recherche und der Kurssuche." : ""}`],
  ];
  $("#wirkung").replaceChildren(...zeilen.map(([name, wert]) => el("div", {}, el("dt", { textContent: name }), el("dd", { textContent: wert }))));
}

// Die Angabe, aus der der Wert eines Kriteriums entsteht.
function angabe(k, uni, kosten) {
  if (k === "kosten") return kosten ? `${euro(kosten.netto)} Eigenanteil` : "Kosten unbekannt";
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
      el("tbody", {}, ...beitraege.map(({ k, wert, anteil, punkte }) => el("tr", {},
        el("th", { scope: "row" }, KRITERIEN[k], el("small", { textContent: angabe(k, uni, kosten) + (wert === null ? ", zählt neutral" : "") })),
        zelle(String(Math.round((wert ?? 0.5) * 100))), zelle(`${Math.round(anteil * 100)} %`), zelle(komma(punkte))))),
      el("tfoot", {}, el("tr", {}, el("th", { scope: "row", colSpan: 3, textContent: "Passung, gerundet" }), zelle(String(passung))))),
    el("p", { textContent: [platzText(sichtbar, i), platzGesamt !== i + 1 && `Ohne Filter und Suche wäre es Platz ${platzGesamt}.`].filter(Boolean).join(" ") }));
}

function zeigeZeilen() {
  const p = state.profil;
  const budget = Number(p.budget);
  const suche = $("#f-text").value.trim().toLowerCase();
  const alle = ranking(alleUnis(), p, state.gewichte);
  const sichtbar = alle.filter(({ uni, kosten }) =>
    (!$("#f-auswahl").checked || !ausgeblendet(uni, p)) &&
    (!$("#f-budget").checked || !(budget > 0) || (kosten && kosten.netto <= budget)) &&
    `${uni.name} ${uni.stadt} ${uni.land}`.toLowerCase().includes(suche));
  globus?.zeige(sichtbar, p);
  zeigeWirkung(alle);
  $("#anzahl").textContent = `${sichtbar.length} von ${alle.length} Hochschulen nach Passung` + (p.abschluss === "Master" ? ". Achtung: Die vorhandenen Daten gelten für den Bachelor." : "");
  $("#l-marke").hidden = !(budget > 0);
  $("#l-ohne").hidden = budget > 0;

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
    const knopf = el("button", { type: "button", textContent: "Learning Agreement", ariaLabel: `Learning Agreement für ${uni.name}` });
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
          paare("fakten", [["Unterricht", uni.sprache]]),
          uni.notiz && el("p", { textContent: uni.notiz }),
          uni.fachText && el("p", { textContent: uni.fachText }),
          el("p", { className: "taten" }, knopf, link(uni.quelle, "Quelle"))),
        kostenForm(uni))));
    eintrag.dataset.name = uni.name;
    eintrag.style.viewTransitionName = `u-${CSS.escape(uni.name)}`;
    if (offen.has(uni.name) && $("details", eintrag)) $("details", eintrag).open = true;
    return eintrag;
  }));
}
["#f-auswahl", "#f-budget"].forEach((sel) => $(sel).addEventListener("change", () => sanft(zeigeZeilen)));
$("#f-text").addEventListener("input", zeigeZeilen);
$("#neu").addEventListener("click", () => {
  if (!confirm("Profil, Module, Recherche und eigene Kosten wirklich löschen?")) return;
  try { localStorage.removeItem(SPEICHER); } catch {}
  location.reload();
});

/* Learning-Agreement-Vorschau */
let vorschauUni;
function zeigeVorschau() {
  const gewaehlt = state.module.filter((m) => m.gewaehlt);
  const ergebnis = state.agreements[vorschauUni.name];
  $("#v-suchen").hidden = !gewaehlt.length;
  $("#v-ki-aus").hidden = ki || !gewaehlt.length;
  if (!gewaehlt.length) {
    const knopf = el("button", { type: "button", textContent: "Module auswählen" });
    knopf.addEventListener("click", () => { $("#vorschau").close(); zeige(2); });
    return $("#v-inhalt").replaceChildren(el("p", { textContent: "Wähle zuerst die Module aus, die du im Ausland ersetzen willst." }), knopf);
  }
  const zeilen = gewaehlt.map((m) => {
    const treffer = ergebnis?.zuordnungen.filter((z) => z.modul === m.name && z.kurs) ?? [];
    const kurse = treffer.map((z) => el("p", {}, z.kurs + (z.ects ? ` (${z.ects} ECTS) ` : " "), link(z.url, "Quelle"), z.begruendung && el("small", { textContent: z.begruendung })));
    return el("li", {},
      el("strong", { textContent: m.name + (m.ects ? ` (${m.ects} ECTS)` : "") }),
      ...(kurse.length ? kurse : [el("p", { className: "neben", textContent: ergebnis ? "Kein passender Kurs gefunden." : "Kurs an der Gasthochschule: noch offen" })]));
  });
  const summe = gewaehlt.reduce((s, m) => s + (m.ects || 0), 0);
  $("#v-inhalt").replaceChildren(el("ul", { className: "zuordnung" }, ...zeilen),
    el("p", { textContent: `Zu ersetzen: ${summe} ECTS` }),
    ergebnis?.hinweis ? el("p", { textContent: ergebnis.hinweis }) : "");
}
function oeffneVorschau(uni) {
  vorschauUni = uni;
  $("#v-titel").textContent = uni.name;
  $("#v-status").textContent = "";
  zeigeVorschau();
  $("#vorschau").showModal();
}
$("#v-suchen").addEventListener("click", () => {
  const uni = vorschauUni;
  mitStatus($("#v-suchen"), $("#v-status"), "Die KI durchsucht das Kursangebot. Das dauert ein paar Minuten …", async () => {
    state.agreements[uni.name] = await api("/api/agreement", { profile: state.profil, modules: state.module.filter((m) => m.gewaehlt), uni });
    speichern();
    if (vorschauUni === uni) zeigeVorschau();
  });
});

/* Start */
document.addEventListener("click", (e) => {
  const ziel = e.target.closest("[data-ziel]");
  if (ziel) zeige(Number(ziel.dataset.ziel));
});
formularFuellen();
zeigeReise();
zeigeModule();
try {
  const lade = async (url) => {
    const antwort = await fetch(url);
    if (!antwort.ok) throw new Error(url);
    return antwort.json();
  };
  // Auf GitHub Pages gibt es keine API.
  [basis, { ki }] = await Promise.all([lade("unis.json"), import.meta.env.PUBLIC_OHNE_KI ? { ki: false } : lade("api/status")]);
} catch {
  $("main").prepend(el("p", { className: "fehler", role: "alert", textContent: "Die Daten konnten nicht geladen werden. Läuft der Server?" }));
}
$$(".ki-aus").forEach((hinweis) => { hinweis.hidden = ki; });
$$("[data-ki]").forEach((knopf) => { knopf.disabled = !ki; });
zeige(state.schritt, false);
// Der Globus lädt d3 und die Kartendaten erst, wenn die Seite schon bedienbar ist.
try {
  globus = await import("./globus.js").then((m) => m.baueGlobus($("#globus"), { euro }));
  zeigeZeilen();
} catch {
  $(".globus-hinweis").textContent = "Der Globus konnte nicht geladen werden. Das Ranking funktioniert weiter.";
}
