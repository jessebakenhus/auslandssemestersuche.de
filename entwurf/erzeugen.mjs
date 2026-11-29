// Erzeugt die Entwürfe A und B aus echten App-Daten. Aufruf: node entwurf.mjs <Projektordner>
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

const projekt = process.argv[2];
const { KRITERIEN, ranking, startGewichte, zusammenfuehren, balken } = await import(join(projekt, "src/lib/ranking.js"));
const unis = JSON.parse(await readFile(join(projekt, "public/unis.json"), "utf8"));

// Beispielprofil: Werte, die man in Schritt 1 eintragen würde.
const profil = { hochschule: "Hochschule Düsseldorf", semester: "Sommersemester", jahr: 2027, budget: 9000, promos: true, bafoeg: "unsicher", regionen: [], weg: "beides" };
const gewichte = startGewichte();
const alle = ranking(zusammenfuehren(unis, [], profil), profil, gewichte);
const skala = Math.max(1, profil.budget, ...alle.map((z) => z.kosten?.brutto ?? 0));

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const euro = (v) => `${Math.round(v).toLocaleString("de-DE")} €`;
const zeilen = alle.slice(0, 8).map(({ uni, kosten: k, passung }, i) => {
  const b = balken(k, profil.budget, skala);
  return {
    nr: i + 1, name: esc(uni.name), ort: esc(`${uni.stadt}, ${uni.land}`), partner: uni.weg === "Partner",
    weg: uni.weg === "Partner" ? "Partnerhochschule" : "Free Mover",
    passung, netto: euro(k.netto), brutto: euro(k.brutto), foerderung: k.brutto - k.netto,
    abstand: b.abstand, b, the: esc(uni.the && uni.the !== "–" ? `THE-Rang ${uni.the}` : "THE-Rang unbekannt"), nachweis: esc(uni.nachweis),
  };
});
const abstandText = (z) => z.abstand === 0 ? "Genau im Budget" : `${euro(Math.abs(z.abstand))} ${z.abstand < 0 ? "über" : "unter"} Budget`;
const gesamtText = (z) => `Gesamt ${z.brutto}, ${z.foerderung ? `Förderung ${euro(z.foerderung)}` : "keine Förderung"}`;
const balkenHtml = (z) => `<div class="balken" aria-hidden="true"><span class="anteil" style="width:${z.b.anteil}%"></span><span class="foerd" style="width:${z.b.foerderung}%"></span><span class="marke" style="left:${z.b.marke}%"></span></div>`;
const regler = Object.entries(KRITERIEN).map(([key, name]) =>
  `<label class="regler"><span>${esc(name)}</span><input type="range" min="0" max="5" value="${gewichte[key]}"><output>${gewichte[key]}</output></label>`).join("");
const schritte = ["Fragen", "Modulhandbuch", "Recherche", "Ranking"];
const kopfDaten = [["Ab", profil.hochschule], ["Semester", `${profil.semester} ${profil.jahr}`], ["Budget", euro(profil.budget)]];
const seite = (titel, css, body) => `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titel}</title>
<style>${css}</style>
</head>
<body>
${body}
</body>
</html>
`;

/* A: Fahrplan */
const cssA = `
:root { --papier: #fbfbf9; --text: #111312; --neben: #555b57; --linie: #d6d9d4; --kante: #111312; --akzent: #1f5f73; --foerd: #c3c9c1; --rot: #a3271c; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--papier); color: var(--text); font: 400 16px/1.5 "Helvetica Neue", Helvetica, Arial, sans-serif; font-variant-numeric: tabular-nums; }
.innen { max-width: 1120px; margin: 0 auto; padding: 0 32px; }
button, input { font: inherit; color: inherit; }
header { border-top: 8px solid var(--kante); padding-top: 24px; }
.kopf { display: grid; grid-template-columns: 1fr auto; gap: 16px 48px; align-items: end; padding-bottom: 16px; border-bottom: 2px solid var(--kante); }
h1 { margin: 0; font-size: 44px; line-height: 1.05; font-weight: 600; letter-spacing: -.02em; }
.kopf > * { min-width: 0; }
.kopf p { margin: 8px 0 0; color: var(--neben); }
dl { display: grid; grid-template-columns: repeat(3, auto); gap: 0 32px; margin: 0; }
dt { font-size: 13px; color: var(--neben); }
dd { margin: 0; font-weight: 600; white-space: nowrap; }
.route ol { list-style: none; display: grid; grid-template-columns: repeat(4, 1fr); margin: 0; padding: 20px 0 0; }
.route li { position: relative; }
.route li:not(:last-child)::after { content: ""; position: absolute; top: 5px; left: 12px; right: 0; height: 2px; background: var(--kante); }
.route button { display: block; min-height: 44px; padding: 20px 8px 0 0; border: 0; background: none; cursor: pointer; text-align: left; color: var(--neben); }
.route button::before { content: ""; position: absolute; top: 0; left: 0; width: 12px; height: 12px; border: 2px solid var(--kante); border-radius: 50%; background: var(--papier); }
.route [aria-current] { color: var(--text); font-weight: 600; }
.route [aria-current]::before { background: var(--akzent); border-color: var(--akzent); box-shadow: 0 0 0 4px var(--papier), 0 0 0 6px var(--akzent); }
h2 { font-size: 20px; font-weight: 600; margin: 0; }
.gewichte { display: grid; gap: 12px; margin-top: 40px; padding-top: 12px; border-top: 2px solid var(--kante); }
.regler-reihe { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px 24px; }
.regler { display: grid; grid-template-columns: 1fr 2ch; gap: 0 8px; align-items: center; font-size: 14px; }
.regler span { grid-column: 1 / -1; color: var(--neben); }
.regler input { width: 100%; min-height: 32px; margin: 0; accent-color: var(--akzent); }
.regler output { font-weight: 600; text-align: right; }
.uebersicht { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 24px; align-items: baseline; margin-top: 40px; padding-top: 12px; border-top: 2px solid var(--kante); }
.legende { display: flex; flex-wrap: wrap; gap: 4px 20px; font-size: 14px; color: var(--neben); }
.legende span { display: inline-flex; align-items: center; gap: 8px; }
.legende i { display: inline-block; width: 20px; height: 8px; }
.legende .strich { width: 2px; height: 16px; background: var(--kante); }
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 16px; }
th { font-size: 13px; font-weight: 400; color: var(--neben); text-align: left; padding: 0 16px 8px 0; border-bottom: 1px solid var(--kante); }
td { vertical-align: top; padding: 16px 16px 16px 0; border-bottom: 1px solid var(--linie); }
th:last-child, td:last-child { padding-right: 0; }
.c-nr { width: 56px; } .c-pass { width: 96px; } .c-zahlt { width: 176px; text-align: right; } .c-rang { width: 17%; } .c-la { width: 104px; }
.nr { font-size: 28px; line-height: 1; font-weight: 600; }
.name { font-size: 17px; font-weight: 600; line-height: 1.3; }
.klein { display: block; font-size: 14px; line-height: 1.4; color: var(--neben); }
.weg { display: inline-block; margin-top: 4px; padding-left: 8px; border-left: 3px solid var(--kante); font-size: 13px; }
.weg.frei { border-left-color: var(--foerd); }
.gross { font-size: 28px; line-height: 1; font-weight: 600; }
.zahlt { display: block; font-size: 24px; line-height: 1.2; font-weight: 600; color: var(--akzent); white-space: nowrap; }
.ueber { color: var(--rot); }
.nur-handy { display: none; }
.balken { position: relative; display: flex; height: 10px; margin: 8px 0 8px; border-bottom: 1px solid var(--linie); }
.anteil { background: var(--akzent); }
.foerd { background: repeating-linear-gradient(135deg, var(--foerd) 0 2px, transparent 2px 5px); box-shadow: inset 0 0 0 1px var(--foerd); }
.marke { position: absolute; top: -5px; width: 2px; height: 20px; margin-left: -1px; background: var(--kante); }
.vorschau { min-height: 44px; width: 100%; padding: 0 12px; border: 1px solid var(--kante); border-radius: 2px; background: var(--papier); cursor: pointer; }
.vorschau:hover { background: var(--kante); color: var(--papier); }
:focus-visible { outline: 2px solid var(--akzent); outline-offset: 2px; }
footer { margin: 24px 0 64px; font-size: 14px; color: var(--neben); }
@media (max-width: 720px) {
  .innen { padding: 0 16px; }
  .kopf { grid-template-columns: 1fr; }
  h1 { font-size: 34px; }
  dl { grid-template-columns: 1fr 1fr; gap: 8px 16px; }
  dl div:first-child { grid-column: 1 / -1; }
  .route button { font-size: 13px; }
  .regler-reihe { grid-template-columns: 1fr 1fr; }
  thead { display: none; }
  table, tbody { display: block; }
  tr { display: grid; grid-template-columns: 40px 1fr auto; grid-template-areas: "nr hs hs" ". pass zahlt" ". kosten kosten" ". rang rang" ". la la"; gap: 8px 12px; padding: 16px 0; border-bottom: 1px solid var(--linie); }
  td { display: block; padding: 0; border: 0; width: auto !important; }
  td:nth-child(1) { grid-area: nr; } td:nth-child(2) { grid-area: hs; } td:nth-child(3) { grid-area: pass; } td:nth-child(4) { grid-area: kosten; }
  td:nth-child(5) { grid-area: zahlt; } td:nth-child(6) { grid-area: rang; } td:nth-child(7) { grid-area: la; }
  .nur-handy { display: block; }
  .vorschau { width: auto; }
}`;

const bodyA = `<header class="innen">
  <div class="kopf">
    <div>
      <h1>Auslands&shy;semester&shy;suche</h1>
      <p>Vergleiche Hochschulen nach Kosten, Förderung und deinen Zielen</p>
    </div>
    <dl>${kopfDaten.map(([t, d]) => `<div><dt>${t}</dt><dd>${esc(d)}</dd></div>`).join("")}</dl>
  </div>
  <nav class="route" aria-label="Schritte"><ol>${schritte.map((s, i) => `<li><button type="button"${i === 3 ? ' aria-current="step"' : ""}>${i + 1} ${s}</button></li>`).join("")}</ol></nav>
</header>
<main class="innen">
  <section class="gewichte"><h2>Was zählt wie viel</h2><div class="regler-reihe">${regler}</div></section>
  <div class="uebersicht">
    <h2>${alle.length} Hochschulen, sortiert nach Passung</h2>
    <p class="legende"><span><i class="anteil"></i>Dein Anteil</span><span><i class="foerd"></i>Förderung</span><span><i class="strich"></i>Dein Budget</span></p>
  </div>
  <table>
    <thead><tr><th class="c-nr">Platz</th><th>Hochschule</th><th class="c-pass">Passung</th><th>Kosten</th><th class="c-zahlt">Du zahlst ca.</th><th class="c-rang">Rang und Sprache</th><th class="c-la"><span class="nur-lesen">Learning Agreement</span></th></tr></thead>
    <tbody>${zeilen.map((z) => `
      <tr>
        <td><span class="nr">${z.nr}</span></td>
        <td><span class="name">${z.name}</span><span class="klein">${z.ort}</span><span class="weg${z.partner ? "" : " frei"}">${z.weg}</span></td>
        <td><span class="gross">${z.passung}</span><span class="klein">von 100</span></td>
        <td>${balkenHtml(z)}<span class="klein">${gesamtText(z)}</span></td>
        <td class="c-zahlt"><span class="klein nur-handy">Du zahlst ca.</span><span class="zahlt">${z.netto}</span><span class="klein${z.abstand < 0 ? " ueber" : ""}">${abstandText(z)}</span></td>
        <td><span class="klein">${z.the}</span><span class="klein">${z.nachweis}</span></td>
        <td><button type="button" class="vorschau" aria-label="Learning Agreement für ${z.name}">Vorschau</button></td>
      </tr>`).join("")}
    </tbody>
  </table>
  <footer>Entwurf A mit den ersten 8 von ${alle.length} Hochschulen. Beispielprofil: Hochschule Düsseldorf, PROMOS eingerechnet, BAföG unklar.</footer>
</main>`;

/* B: Reiseatlas mit Fahrplanraster */
function hoehenlinien() {
  // Gleiche Form, nur skaliert: so kreuzen sich die Linien nie, wie auf einer echten Karte.
  const form = (t) => 1 + 0.16 * Math.sin(3 * t + 0.6) + 0.08 * Math.sin(5 * t + 1.9);
  let pfade = "";
  for (let i = 1; i <= 14; i++) {
    const r = 15 * i, cx = 470 - i * 3, cy = 130 + i * 2;
    const punkte = Array.from({ length: 96 }, (_, a) => {
      const t = (a / 96) * 2 * Math.PI;
      return `${(cx + Math.cos(t) * r * 1.5 * form(t)).toFixed(1)} ${(cy + Math.sin(t) * r * form(t)).toFixed(1)}`;
    });
    pfade += `<path d="M${punkte.join("L")}Z"${i % 5 === 0 ? ' class="index"' : ""}/>`;
  }
  return `<svg class="hoehen" viewBox="0 0 600 240" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">${pfade}</svg>`;
}

const cssB = `
:root { --papier: #f3efe5; --flaeche: #ebe5d7; --text: #23201b; --neben: #645d53; --linie: #d6cdbb; --hoehe: #d3c8b1; --akzent: #1f5f73; --foerd: #c9bea6; --rot: #9b2c22; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--papier); color: var(--text); font: 400 16px/1.55 "Avenir Next", Avenir, system-ui, sans-serif; font-variant-numeric: tabular-nums; }
button, input { font: inherit; color: inherit; }
.innen { max-width: 1040px; margin: 0 auto; padding: 0 32px; }
.serif, h1, h2, .name, .nr { font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; }
header { padding-top: 32px; }
.blatt { position: relative; overflow: hidden; border: 3px double var(--text); padding: 32px 32px 24px; background: var(--papier); }
.hoehen { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: var(--hoehe); stroke-width: 1; }
.hoehen .index { stroke-width: 2; }
.blatt > :not(svg) { position: relative; }
h1 { margin: 0; font-size: 52px; line-height: 1.05; font-weight: 600; }
.blatt p { margin: 8px 0 0; max-width: 32ch; font-size: 18px; }
dl { display: flex; flex-wrap: wrap; gap: 4px 24px; margin: 24px 0 0; font-size: 14px; }
dl div { display: flex; gap: 8px; padding: 2px 8px; background: var(--papier); }
dt { color: var(--neben); }
dd { margin: 0; font-weight: 600; white-space: nowrap; }
.schritte { list-style: none; display: flex; flex-wrap: wrap; gap: 0 24px; margin: 0; padding: 12px 0; border-bottom: 1px solid var(--linie); }
.schritte button { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0; border: 0; background: none; color: var(--neben); cursor: pointer; }
.schritte b { display: inline-grid; place-items: center; width: 24px; height: 24px; border: 1px solid currentColor; font-weight: 600; font-size: 13px; }
.schritte [aria-current] { color: var(--text); font-weight: 600; }
.schritte [aria-current] b { background: var(--akzent); border-color: var(--akzent); color: #fff; }
h2 { font-size: 24px; font-weight: 600; margin: 0; }
.gewichte { display: grid; gap: 12px; margin-top: 32px; }
.regler-reihe { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px 24px; }
.regler { display: grid; grid-template-columns: 1fr 2ch; gap: 0 8px; align-items: center; font-size: 14px; }
.regler span { grid-column: 1 / -1; color: var(--neben); }
.regler input { width: 100%; min-height: 32px; margin: 0; accent-color: var(--akzent); }
.regler output { font-weight: 600; text-align: right; }
.kopfzeile { display: grid; grid-template-columns: 1fr auto; gap: 16px 32px; align-items: end; margin-top: 40px; padding-bottom: 12px; border-bottom: 2px solid var(--text); }
.legende { display: grid; grid-template-columns: auto auto; gap: 4px 24px; margin: 0; padding: 8px 12px; border: 1px solid var(--text); font-size: 13px; }
.legende span { display: inline-flex; align-items: center; gap: 8px; }
.legende i { display: inline-block; width: 20px; height: 8px; }
.legende .strich { width: 2px; height: 14px; background: var(--text); }
.legende i.zeichen { width: 10px; height: 10px; }
.zeichen { display: inline-block; flex: none; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--text); }
.zeichen.partner { background: var(--text); }
ol.register { list-style: none; margin: 0; padding: 0; }
.eintrag { display: grid; grid-template-columns: 48px minmax(0, 1fr) 208px; gap: 0 24px; padding: 16px 0; border-bottom: 1px solid var(--linie); }
.nr { font-size: 30px; line-height: 1; font-weight: 600; color: var(--neben); }
.zeile { display: flex; align-items: baseline; gap: 8px; }
.zeile .zeichen { align-self: center; }
.name { font-size: 20px; font-weight: 600; line-height: 1.25; }
.punkte { flex: 1 1 24px; min-width: 24px; border-bottom: 2px dotted var(--neben); opacity: .55; }
.zahlt { font-size: 22px; font-weight: 600; color: var(--akzent); white-space: nowrap; }
.unter { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 16px; font-size: 14px; color: var(--neben); }
.ueber { color: var(--rot); }
.balken { position: relative; display: flex; height: 8px; margin: 8px 0 4px; background: var(--flaeche); }
.anteil { background: var(--akzent); }
.foerd { background: var(--foerd); }
.marke { position: absolute; top: -4px; width: 2px; height: 16px; margin-left: -1px; background: var(--text); }
.mehr { font-size: 14px; color: var(--neben); }
.pass { display: flex; align-items: baseline; gap: 6px; color: var(--text); }
.pass strong { font-family: "Iowan Old Style", Palatino, Georgia, serif; font-size: 26px; line-height: 1.1; }
.mehr p { margin: 4px 0 8px; }
.vorschau { min-height: 44px; padding: 0 16px; border: 1px solid var(--text); background: transparent; cursor: pointer; }
.vorschau:hover { background: var(--text); color: var(--papier); }
:focus-visible { outline: 2px solid var(--akzent); outline-offset: 2px; }
footer { margin: 24px 0 64px; font-size: 14px; color: var(--neben); }
@media (max-width: 720px) {
  .innen { padding: 0 16px; }
  header { padding-top: 16px; }
  .blatt { padding: 24px 16px 16px; }
  h1 { font-size: 36px; }
  .kopfzeile { grid-template-columns: 1fr; }
  .regler-reihe { grid-template-columns: 1fr 1fr; }
  .eintrag { grid-template-columns: 32px minmax(0, 1fr); gap: 8px 12px; }
  .mehr { grid-column: 2; display: grid; grid-template-columns: 1fr auto; gap: 0 12px; align-items: end; }
  .mehr .pass { grid-column: 1 / -1; }
  .nr { font-size: 24px; }
  .name { font-size: 18px; }
  .zeile { flex-wrap: wrap; }
  .punkte { display: none; }
  .zeile .zahlt { flex-basis: 100%; }
}`;

const bodyB = `<header class="innen">
  <div class="blatt">
    ${hoehenlinien()}
    <h1>Auslands&shy;semester&shy;suche</h1>
    <p>Vergleiche Hochschulen nach Kosten, Förderung und deinen Zielen</p>
    <dl>${kopfDaten.map(([t, d]) => `<div><dt>${t}</dt><dd>${esc(d)}</dd></div>`).join("")}</dl>
  </div>
  <nav aria-label="Schritte"><ol class="schritte">${schritte.map((s, i) => `<li><button type="button"${i === 3 ? ' aria-current="step"' : ""}><b>${i + 1}</b>${s}</button></li>`).join("")}</ol></nav>
</header>
<main class="innen">
  <section class="gewichte"><h2>Was zählt wie viel</h2><div class="regler-reihe">${regler}</div></section>
  <div class="kopfzeile">
    <h2>Register: ${alle.length} Hochschulen nach Passung</h2>
    <p class="legende"><span><i class="zeichen partner"></i>Partnerhochschule</span><span><i class="anteil"></i>Dein Anteil</span><span><i class="zeichen"></i>Free Mover</span><span><i class="foerd"></i>Förderung</span><span></span><span><i class="strich"></i>Dein Budget</span></p>
  </div>
  <ol class="register">${zeilen.map((z) => `
    <li class="eintrag">
      <span class="nr">${z.nr}</span>
      <div>
        <div class="zeile"><span class="zeichen${z.partner ? " partner" : ""}" title="${z.weg}"></span><span class="name">${z.name}</span><span class="punkte"></span><span class="zahlt">${z.netto}</span></div>
        <div class="unter"><span>${z.ort} · ${z.weg}</span><span class="${z.abstand < 0 ? "ueber" : ""}">${abstandText(z)}</span></div>
        ${balkenHtml(z)}
        <div class="unter"><span>${gesamtText(z)}</span></div>
      </div>
      <div class="mehr">
        <span class="pass"><strong>${z.passung}</strong>von 100 Passung</span>
        <p>${z.the}<br>${z.nachweis}</p>
        <button type="button" class="vorschau" aria-label="Learning Agreement für ${z.name}">Vorschau</button>
      </div>
    </li>`).join("")}
  </ol>
  <footer>Entwurf B mit den ersten 8 von ${alle.length} Hochschulen. Beispielprofil: Hochschule Düsseldorf, PROMOS eingerechnet, BAföG unklar.</footer>
</main>`;

await mkdir(join(projekt, "entwurf"), { recursive: true });
await writeFile(join(projekt, "entwurf/a-fahrplan.html"), seite("Entwurf A Fahrplan", cssA, bodyA));
await writeFile(join(projekt, "entwurf/b-atlas.html"), seite("Entwurf B Atlas", cssB, bodyB));
console.log("ok", zeilen.length, skala);
