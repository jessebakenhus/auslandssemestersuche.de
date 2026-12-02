// Erzeugt Entwurf C (Atlas-Globus) aus echten Daten. Aufruf: node entwurf/globus.mjs
// Koordinaten: GeoNames (CC BY 4.0) über all-the-cities. Umrisse: Natural Earth (gemeinfrei) über world-atlas.
import { readFile, writeFile } from "node:fs/promises";
import { feature, mesh } from "topojson-client";
import cities from "all-the-cities";
import { ranking, startGewichte, zusammenfuehren } from "../src/lib/ranking.js";

const lies = (p) => readFile(new URL(`../node_modules/${p}`, import.meta.url), "utf8");
const unis = JSON.parse(await readFile(new URL("../public/unis.json", import.meta.url), "utf8"));

const ISO = { Australien: "AU", Neuseeland: "NZ", USA: "US", Kanada: "CA", Singapur: "SG", Spanien: "ES", Großbritannien: "GB", "Sri Lanka": "LK",
  Österreich: "AT", Irland: "IE", Griechenland: "GR", Niederlande: "NL", Japan: "JP", Türkei: "TR", Thailand: "TH", VAE: "AE", Norwegen: "NO",
  Frankreich: "FR", Vietnam: "VN", Island: "IS", Malaysia: "MY", Finnland: "FI", Portugal: "PT", Italien: "IT", Südkorea: "KR", Deutschland: "DE" };
// Deutsche Namen auf die Schreibweise in GeoNames; „London (Egham)“ liegt in Egham.
const NAME = { Singapur: "Singapore", Mailand: "Milan", "Ho-Chi-Minh-Stadt": "Ho Chi Minh City", "London (Egham)": "Egham", "New York": "New York City" };
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/^St\.? /, "Saint ").toLowerCase();

function ort(stadt, land) {
  let name = NAME[stadt] ?? stadt.split("/")[0];
  const zusatz = name.match(/\(([A-Z]{2})\)/)?.[1]; // US-Bundesstaat wie „(NY)“
  name = name.replace(/\s*\(.*\)/, "");
  const treffer = cities.filter((c) => c.country === ISO[land] && norm(c.name) === norm(name) && (!zusatz || c.adminCode === zusatz));
  const c = treffer.sort((a, b) => b.population - a.population)[0];
  return c && { lon: c.loc.coordinates[0], lat: c.loc.coordinates[1], geonames: c.cityId };
}

// Dasselbe Beispielprofil wie in den Entwürfen A und B.
const profil = { hochschule: "Hochschule Düsseldorf", semester: "Sommersemester", jahr: 2027, budget: 9000, promos: true, bafoeg: "unsicher", regionen: [], weg: "beides" };
const alle = ranking(zusammenfuehren(unis, [], profil), profil, startGewichte());
const fehlt = [];
const punkte = alle.map(({ uni, kosten, passung }) => {
  const o = ort(uni.stadt, uni.land);
  if (!o) fehlt.push(`${uni.stadt}, ${uni.land}`);
  return { name: uni.name, ort: `${uni.stadt}, ${uni.land}`, region: uni.region, partner: uni.weg === "Partner", passung,
    netto: kosten?.netto ?? null, abstand: kosten ? profil.budget - kosten.netto : null, ...o };
});
const heimat = { name: profil.hochschule, ...ort("Düsseldorf", "Deutschland") };
const welt = JSON.parse(await lies("world-atlas/countries-110m.json"));
const daten = { heimat, punkte, budget: profil.budget,
  land: feature(welt, welt.objects.land), grenzen: mesh(welt, welt.objects.countries, (a, b) => a !== b) };
const json = JSON.stringify(daten).replace(/</g, "\\u003c");
const d3 = (await lies("d3-array/dist/d3-array.min.js")) + "\n" + (await lies("d3-geo/dist/d3-geo.min.js"));

const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Entwurf C Globus</title>
<style>
:root { --bg: #f3efe5; --karte: #faf7f0; --flaeche: #e4dccb; --text: #23201b; --neben: #645d53; --linie: #d6cdbb; --rand: #8f8677; --hoehe: #d3c8b1; --akzent: #1f5f73; --fehler: #9b2c22;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 400 16px/1.55 "Avenir Next", Avenir, system-ui, sans-serif; font-variant-numeric: tabular-nums; }
.innen { max-width: 1040px; margin: 0 auto; padding: 32px; }
h1, h2, .name { font-family: var(--serif); font-weight: 600; }
h1 { font-size: 28px; line-height: 1.25; margin: 0 0 4px; }
.neben, small { color: var(--neben); }
small { display: block; font-size: 13px; line-height: 20px; }
button { font: inherit; color: inherit; min-height: 44px; background: transparent; border: 1px solid var(--text); border-radius: 2px; padding: 4px 16px; cursor: pointer; }
:focus-visible { outline: 2px solid var(--akzent); outline-offset: 2px; }
.regionen { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0 0; padding: 0; list-style: none; }
.regionen [aria-pressed="true"] { background: var(--text); color: var(--bg); font-weight: 600; }
.buehne { display: grid; grid-template-columns: minmax(0, 560px) minmax(0, 1fr); gap: 32px; align-items: start; margin-top: 24px; }
.kugel { position: relative; border: 3px double var(--text); padding: 12px; background: var(--bg); }
svg { display: block; width: 100%; height: auto; touch-action: none; cursor: grab; }
svg.zieht { cursor: grabbing; }
.wasser { fill: var(--karte); stroke: var(--text); stroke-width: 1.5; }
.netz { fill: none; stroke: var(--hoehe); stroke-width: .6; }
.land { fill: var(--flaeche); stroke: none; }
.grenzen { fill: none; stroke: var(--karte); stroke-width: .6; }
.route { fill: none; stroke: var(--akzent); stroke-width: 2; stroke-dasharray: 2 5; stroke-linecap: round; }
.punkt { fill: var(--karte); stroke: var(--text); stroke-width: 1.5; }
.punkt.partner { fill: var(--text); }
.punkt.leise { opacity: .25; }
.punkt.gewaehlt { fill: var(--akzent); stroke: var(--akzent); }
.heimat { fill: var(--text); }
.schild rect { fill: var(--karte); stroke: var(--text); }
.schild text { font-size: 13px; fill: var(--text); }
.schild .betrag { font-weight: 600; fill: var(--akzent); }
.legende { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 12px 0 0; font-size: 13px; color: var(--neben); }
.legende span { display: inline-flex; gap: 6px; align-items: center; }
.legende i { width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--text); }
.legende i.p { background: var(--text); }
.legende i.h { border-radius: 0; background: var(--text); }
.legende i.r { width: 20px; height: 0; border: 0; border-top: 2px dotted var(--akzent); border-radius: 0; }
ol { list-style: none; margin: 0; padding: 0; border-top: 2px solid var(--text); }
#liste button { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; gap: 0 12px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--linie); border-radius: 0; padding: 12px 0; }
#liste button:hover { background: var(--karte); }
#liste button[aria-current="true"] { box-shadow: inset 3px 0 var(--akzent); padding-left: 8px; }
.nr { font-family: var(--serif); color: var(--neben); }
.name { font-size: 17px; line-height: 1.3; }
.zahl { font-weight: 600; color: var(--akzent); white-space: nowrap; }
.ueber { color: var(--fehler); }
.quelle { margin-top: 32px; font-size: 13px; color: var(--neben); max-width: 72ch; }
@media (max-width: 720px) {
  .innen { padding: 16px; }
  .buehne { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .kugel { padding: 4px; }
}
</style>
</head>
<body>
<main class="innen">
  <h1>Von ${heimat.name} aus</h1>
  <p class="neben" style="margin:0">Ziehen dreht die Kugel. Eine Hochschule in der Liste wählen zeigt den Weg und deinen Anteil.</p>
  <ul class="regionen" id="regionen"></ul>
  <div class="buehne">
    <div class="kugel">
      <svg id="globus" viewBox="0 0 560 560" role="img" aria-label="Globus mit den Hochschulen der aktuellen Auswahl"></svg>
      <p class="legende"><span><i class="h"></i>${heimat.name}</span><span><i class="p"></i>Partnerhochschule</span><span><i></i>Free Mover</span><span><i class="r"></i>Weg</span></p>
    </div>
    <div>
      <p id="anzahl" class="neben" role="status" style="margin:0 0 8px"></p>
      <ol id="liste"></ol>
    </div>
  </div>
  <p class="quelle">Beispielprofil mit Budget ${daten.budget.toLocaleString("de-DE")} €. Stadtkoordinaten: GeoNames (CC BY 4.0), Ländergrenzen: Natural Earth. Punkte stehen auf der Stadt, nicht auf dem Campus.${fehlt.length ? ` Ohne Koordinate: ${fehlt.join("; ")}.` : ""}</p>
</main>
<script>${d3}</script>
<script>
const D = ${json};
const NS = "http://www.w3.org/2000/svg";
const svg = document.getElementById("globus");
const euro = (v) => Math.round(v).toLocaleString("de-DE") + "\\u00a0€";
const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
const neu = (tag, cls, parent = svg) => { const e = document.createElementNS(NS, tag); if (cls) e.setAttribute("class", cls); parent.append(e); return e; };

const proj = d3.geoOrthographic().scale(266).translate([280, 280]).rotate([-D.heimat.lon, -D.heimat.lat]);
const pfad = d3.geoPath(proj);
const wasser = neu("path", "wasser"), netz = neu("path", "netz"), land = neu("path", "land"), grenzen = neu("path", "grenzen"), route = neu("path", "route");
const ebene = neu("g");
const heimat = neu("rect", "heimat");
const schild = neu("g", "schild"); const schildRand = neu("rect", "", schild); const schildName = neu("text", "", schild); const schildZahl = neu("text", "betrag", schild);
const netzDaten = d3.geoGraticule10();
const mitOrt = D.punkte.filter((p) => p.lon != null);
const kreise = mitOrt.map((p) => { const c = neu("circle", "punkt" + (p.partner ? " partner" : ""), ebene); c.setAttribute("r", 4.5); c.addEventListener("click", () => waehle(p)); return c; });

let region = "Alle", gewaehlt = null;
const sichtbar = (lon, lat) => { const r = proj.rotate(); return d3.geoDistance([lon, lat], [-r[0], -r[1]]) < Math.PI / 2 - 0.01; };

function zeichne() {
  wasser.setAttribute("d", pfad({ type: "Sphere" }));
  netz.setAttribute("d", pfad(netzDaten));
  land.setAttribute("d", pfad(D.land));
  grenzen.setAttribute("d", pfad(D.grenzen));
  mitOrt.forEach((p, i) => {
    const an = sichtbar(p.lon, p.lat);
    kreise[i].style.display = an ? "" : "none";
    if (!an) return;
    const [x, y] = proj([p.lon, p.lat]);
    kreise[i].setAttribute("cx", x); kreise[i].setAttribute("cy", y);
    kreise[i].classList.toggle("leise", region !== "Alle" && p.region !== region);
    kreise[i].classList.toggle("gewaehlt", p === gewaehlt);
  });
  const h = sichtbar(D.heimat.lon, D.heimat.lat);
  heimat.style.display = h ? "" : "none";
  if (h) { const [x, y] = proj([D.heimat.lon, D.heimat.lat]); heimat.setAttribute("x", x - 5); heimat.setAttribute("y", y - 5); heimat.setAttribute("width", 10); heimat.setAttribute("height", 10); }
  route.setAttribute("d", gewaehlt ? pfad({ type: "LineString", coordinates: [[D.heimat.lon, D.heimat.lat], [gewaehlt.lon, gewaehlt.lat]] }) || "" : "");
  const s = gewaehlt && sichtbar(gewaehlt.lon, gewaehlt.lat);
  schild.style.display = s ? "" : "none";
  if (s) {
    const [x, y] = proj([gewaehlt.lon, gewaehlt.lat]);
    schildName.textContent = gewaehlt.name;
    schildZahl.textContent = gewaehlt.netto == null ? "Kosten unbekannt" : euro(gewaehlt.netto);
    const breite = Math.max(schildName.getComputedTextLength(), schildZahl.getComputedTextLength()) + 20;
    const links = x + 12 + breite <= 556 ? x + 12 : Math.max(4, x - 12 - breite), oben = Math.min(Math.max(y - 46, 4), 556 - 44);
    schildRand.setAttribute("x", links); schildRand.setAttribute("y", oben); schildRand.setAttribute("width", breite); schildRand.setAttribute("height", 44);
    schildName.setAttribute("x", links + 10); schildName.setAttribute("y", oben + 18);
    schildZahl.setAttribute("x", links + 10); schildZahl.setAttribute("y", oben + 36);
  }
}

// Drehen zum Ziel auf dem kürzeren Weg; bei „Bewegung reduzieren“ sofort.
let lauf = 0;
function drehZu([lon, lat]) {
  const [a0, b0] = proj.rotate(), a1 = -lon, b1 = -lat;
  const da = ((a1 - a0 + 540) % 360) - 180, db = b1 - b0, start = performance.now(), nr = ++lauf;
  if (ruhig) { proj.rotate([a1, b1]); return zeichne(); }
  requestAnimationFrame(function schritt(t) {
    if (nr !== lauf) return;
    const k = Math.min(1, (t - start) / 700), e = 1 - Math.pow(1 - k, 3);
    proj.rotate([a0 + da * e, b0 + db * e]); zeichne();
    if (k < 1) requestAnimationFrame(schritt);
  });
}

function waehle(p) {
  gewaehlt = p;
  // Mitte zwischen Heimat und Ziel, damit beide auf der Kugel liegen, wenn das geht.
  drehZu(d3.geoInterpolate([D.heimat.lon, D.heimat.lat], [p.lon, p.lat])(0.5));
  liste();
}

function liste() {
  const treffer = D.punkte.filter((p) => region === "Alle" || p.region === region);
  document.getElementById("anzahl").textContent = treffer.length + " Hochschulen nach Passung" + (region === "Alle" ? "" : " in " + region);
  document.getElementById("liste").replaceChildren(...treffer.slice(0, 10).map((p, i) => {
    const b = document.createElement("button");
    b.type = "button";
    if (p === gewaehlt) b.setAttribute("aria-current", "true");
    const zahl = p.netto == null ? "–" : euro(p.netto);
    const abstand = p.abstand == null ? "" : p.abstand >= 0 ? euro(p.abstand) + " unter Budget" : euro(-p.abstand) + " über Budget";
    b.innerHTML = '<span class="nr"></span><span><span class="name"></span><small></small></span><span class="zahl"></span>';
    b.querySelector(".nr").textContent = i + 1;
    b.querySelector(".name").textContent = p.name;
    b.querySelector("small").textContent = p.ort + (abstand ? " · " + abstand : "") + (p.lon == null ? " · ohne Koordinate" : "");
    if (p.abstand < 0) b.querySelector("small").classList.add("ueber");
    b.querySelector(".zahl").textContent = zahl;
    b.disabled = p.lon == null;
    b.addEventListener("click", () => waehle(p));
    const li = document.createElement("li"); li.append(b); return li;
  }));
}

const REGIONEN = ["Alle", ...new Set(D.punkte.map((p) => p.region))];
document.getElementById("regionen").replaceChildren(...REGIONEN.map((r) => {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = r; b.setAttribute("aria-pressed", r === region);
  b.addEventListener("click", () => {
    region = r;
    document.querySelectorAll("#regionen button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    const pk = mitOrt.filter((p) => r === "Alle" || p.region === r);
    // Mittelpunkt der Region als Blickrichtung; „Alle“ schaut von der Heimat aus.
    drehZu(r === "Alle" ? [D.heimat.lon, D.heimat.lat] : d3.geoCentroid({ type: "MultiPoint", coordinates: pk.map((p) => [p.lon, p.lat]) }));
    liste(); zeichne();
  });
  const li = document.createElement("li"); li.append(b); return li;
}));

// Ziehen dreht die Kugel: ein Pixel ist ungefähr ein Grad am Rand der Kugel.
let zug = null;
svg.addEventListener("pointerdown", (e) => { if (e.target.tagName === "circle") return; zug = [e.clientX, e.clientY, ...proj.rotate()]; lauf++; svg.setPointerCapture(e.pointerId); svg.classList.add("zieht"); });
svg.addEventListener("pointermove", (e) => {
  if (!zug) return;
  const f = 560 / svg.getBoundingClientRect().width * 0.25;
  proj.rotate([zug[2] + (e.clientX - zug[0]) * f, Math.max(-80, Math.min(80, zug[3] - (e.clientY - zug[1]) * f))]);
  zeichne();
});
svg.addEventListener("pointerup", () => { zug = null; svg.classList.remove("zieht"); });

liste(); zeichne();
</script>
</body>
</html>
`;
await writeFile(new URL("c-globus.html", import.meta.url), html);
console.log(`c-globus.html: ${(html.length / 1024).toFixed(0)} KB, ${punkte.length - fehlt.length} von ${punkte.length} mit Koordinate`);
if (fehlt.length) console.log("Ohne Treffer:", fehlt);
