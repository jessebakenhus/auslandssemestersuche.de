// Globus neben allen Schritten: zeigt die Hochschulen der Auswahl und den Weg zur gewählten oder bestplatzierten.
import { geoOrthographic, geoPath, geoGraticule10, geoDistance, geoInterpolate } from "d3-geo";
import { feature, mesh } from "topojson-client";
import { heimatOrt } from "../lib/karte.js";

const NS = "http://www.w3.org/2000/svg";
const GROESSE = 560;

export async function baueGlobus(huelle, { euro }) {
  const [orte, welt] = await Promise.all(["orte.json", "welt.json"].map(async (url) => {
    const antwort = await fetch(url);
    if (!antwort.ok) throw new Error(url);
    return antwort.json();
  }));
  const land = feature(welt, welt.objects.land);
  const grenzen = mesh(welt, welt.objects.countries, (a, b) => a !== b);
  const netzDaten = geoGraticule10();
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const svg = huelle.querySelector("svg");
  const neu = (tag, klasse, eltern = svg) => {
    const e = document.createElementNS(NS, tag);
    if (klasse) e.setAttribute("class", klasse);
    eltern.append(e);
    return e;
  };
  const wasser = neu("path", "wasser"), netz = neu("path", "netz"), festland = neu("path", "land"), linien = neu("path", "grenzen"), route = neu("path", "route");
  const ebene = neu("g");
  const heimatZeichen = neu("rect", "heimat");
  heimatZeichen.setAttribute("width", 12); heimatZeichen.setAttribute("height", 12);

  const proj = geoOrthographic().scale(GROESSE / 2 - 14).translate([GROESSE / 2, GROESSE / 2]);
  const pfad = geoPath(proj);
  let punkte = [], kreise = [], heimat = null, gewaehlt = null, erster = null, blick = null;
  // Ohne eigene Wahl zählt Platz 1.
  const aktuell = () => punkte.find((p) => p.name === gewaehlt) ?? punkte[0];

  const sichtbar = (p) => { const [l, b] = proj.rotate(); return geoDistance([p.lon, p.lat], [-l, -b]) < Math.PI / 2 - 0.01; };
  const setze = (e, werte) => Object.entries(werte).forEach(([k, v]) => e.setAttribute(k, v));

  function zeichne() {
    const ziel = aktuell();
    wasser.setAttribute("d", pfad({ type: "Sphere" }));
    netz.setAttribute("d", pfad(netzDaten));
    festland.setAttribute("d", pfad(land));
    linien.setAttribute("d", pfad(grenzen));
    punkte.forEach((p, i) => {
      const an = p.lon != null && sichtbar(p);
      kreise[i].style.display = an ? "" : "none";
      if (!an) return;
      const [x, y] = proj([p.lon, p.lat]);
      setze(kreise[i], { cx: x, cy: y });
      kreise[i].classList.toggle("gewaehlt", p === ziel);
      kreise[i].setAttribute("r", p === ziel ? 9 : 5);
    });
    const h = heimat && sichtbar(heimat);
    heimatZeichen.style.display = h ? "" : "none";
    if (h) { const [x, y] = proj([heimat.lon, heimat.lat]); setze(heimatZeichen, { x: x - 6, y: y - 6 }); }
    route.setAttribute("d", ziel?.lon != null && heimat ? pfad({ type: "LineString", coordinates: [[heimat.lon, heimat.lat], [ziel.lon, ziel.lat]] }) ?? "" : "");
  }

  // Dreht auf dem kürzeren Weg zum Ziel; bei „Bewegung reduzieren“ sofort.
  let lauf = 0;
  function drehZu([lon, lat]) {
    const [a0, b0] = proj.rotate(), da = ((-lon - a0 + 540) % 360) - 180, db = -lat - b0, start = performance.now(), nr = ++lauf;
    if (ruhig) { proj.rotate([a0 + da, b0 + db]); return zeichne(); }
    requestAnimationFrame(function schritt(t) {
      if (nr !== lauf) return;
      const k = Math.min(1, (t - start) / 700), e = 1 - (1 - k) ** 3;
      proj.rotate([a0 + da * e, b0 + db * e]);
      zeichne();
      if (k < 1) requestAnimationFrame(schritt);
    });
  }

  const schreibe = (klasse, text) => { huelle.querySelector(klasse).textContent = text; };
  function zeigeZiel() {
    const z = aktuell();
    schreibe(".ziel-platz", z ? `Platz ${punkte.indexOf(z) + 1} von ${punkte.length}` : "");
    schreibe(".ziel-name", z?.name ?? "Keine Hochschule passt zu deinen Angaben");
    schreibe(".ziel-ort", z?.ort ?? "");
    schreibe(".ziel-kosten", !z ? "" : z.netto == null ? "Kosten unbekannt" : `${euro(z.netto)} Eigenanteil`);
    const knopf = huelle.querySelector("#ziel-oeffnen");
    knopf.hidden = !z;
    knopf.dataset.name = z?.name ?? "";
    // Nur drehen, wenn sich Start oder Ziel geändert hat; sonst bleibt die Kugel, wie sie gezogen wurde.
    const neuerBlick = `${z?.name}|${heimat?.lon}`;
    if (neuerBlick === blick) return zeichne();
    blick = neuerBlick;
    const ort = z?.lon != null ? [z.lon, z.lat] : null, start = heimat && [heimat.lon, heimat.lat];
    // Mitte zwischen Heimat und Ziel, damit beide auf der Kugel liegen, wenn das geht.
    drehZu(ort && start ? geoInterpolate(start, ort)(0.5) : ort ?? start ?? [10, 30]);
  }
  function waehle(name) { gewaehlt = name; zeigeZiel(); }

  // Ziehen dreht die Kugel, ungefähr ein Grad je Pixel am Kugelrand.
  let zug = null;
  svg.addEventListener("pointerdown", (e) => {
    if (e.target.tagName === "circle") return;
    zug = [e.clientX, e.clientY, ...proj.rotate()];
    lauf++;
    svg.setPointerCapture(e.pointerId);
    svg.classList.add("zieht");
  });
  svg.addEventListener("pointermove", (e) => {
    if (!zug) return;
    const f = (GROESSE / svg.getBoundingClientRect().width) * 0.25;
    proj.rotate([zug[2] + (e.clientX - zug[0]) * f, Math.max(-80, Math.min(80, zug[3] - (e.clientY - zug[1]) * f))]);
    zeichne();
  });
  const loslassen = () => { zug = null; svg.classList.remove("zieht"); };
  svg.addEventListener("pointerup", loslassen);
  svg.addEventListener("pointercancel", loslassen);

  return {
    waehle,
    // eintraege: die sichtbaren Zeilen des Rankings ({ uni, kosten }), in derselben Reihenfolge.
    zeige(eintraege, profil) {
      heimat = heimatOrt(profil.hochschule, orte.de);
      punkte = eintraege.map(({ uni, kosten }) => {
        const o = orte.unis[uni.name];
        return { name: uni.name, ort: `${uni.stadt}, ${uni.land}`, partner: uni.weg === "Partner", netto: kosten?.netto ?? null, lon: o?.[0], lat: o?.[1] };
      });
      // Neuer Spitzenreiter: die alte Wahl gilt nicht mehr.
      if (punkte[0]?.name !== erster) gewaehlt = null;
      erster = punkte[0]?.name;
      kreise = punkte.map((p) => {
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("class", `punkt${p.partner ? " partner" : ""}`);
        c.addEventListener("click", () => waehle(p.name));
        return c;
      });
      ebene.replaceChildren(...kreise);
      const ohne = punkte.filter((p) => p.lon == null).length;
      schreibe(".globus-hinweis", [
        heimat ? "" : profil.hochschule ? `Den Ort von „${profil.hochschule}“ erkenne ich am Namen nicht, deshalb ohne Weg.`
          : "Trag unter Fragen deine Hochschule ein, dann zeigt der Globus den Weg.",
        ohne ? `${ohne} ohne Koordinate (aus der Recherche), nur in der Liste.` : "",
      ].filter(Boolean).join(" "));
      zeigeZiel();
    },
  };
}
