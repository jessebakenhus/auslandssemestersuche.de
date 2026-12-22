// Globus neben allen Schritten: zeigt die Hochschulen der Auswahl und den Weg zur gewählten oder bestplatzierten.
import { geoOrthographic, geoPath, geoGraticule10, geoDistance, geoInterpolate } from "d3-geo";
import { feature, mesh } from "topojson-client";
import { heimatOrt } from "../lib/karte.js";

const NS = "http://www.w3.org/2000/svg";
const GROESSE = 560, BASIS = GROESSE / 2 - 14, NAH = 8;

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

  const proj = geoOrthographic().scale(BASIS).translate([GROESSE / 2, GROESSE / 2]);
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

  // Dreht auf dem kürzeren Weg zum Ziel und zoomt dabei auf zoom (1 = ganze Kugel); bei „Bewegung reduzieren“ sofort.
  let lauf = 0;
  const zoomJetzt = () => proj.scale() / BASIS;
  const begrenzt = (z) => Math.max(1, Math.min(NAH, z));
  function drehZu([lon, lat], zoom = zoomJetzt()) {
    const [a0, b0] = proj.rotate(), da = ((-lon - a0 + 540) % 360) - 180, db = -lat - b0, start = performance.now(), nr = ++lauf;
    const s0 = proj.scale(), ds = BASIS * begrenzt(zoom) - s0;
    if (ruhig) { proj.rotate([a0 + da, b0 + db]).scale(s0 + ds); return zeichne(); }
    requestAnimationFrame(function schritt(t) {
      if (nr !== lauf) return;
      const k = Math.min(1, (t - start) / 700), e = 1 - (1 - k) ** 3;
      proj.rotate([a0 + da * e, b0 + db * e]).scale(s0 + ds * e);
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
    drehZu(ort && start ? geoInterpolate(start, ort)(0.5) : ort ?? start ?? [10, 30], 1);
  }
  function waehle(name) { gewaehlt = name; zeigeZiel(); }

  // Mittelpunkt des Blicks, um den Knöpfe und Mausrad zoomen.
  const mitte = () => { const [l, b] = proj.rotate(); return [-l, -b]; };
  const svgPunkt = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * GROESSE / r.width, (e.clientY - r.top) * GROESSE / r.height]; };
  huelle.querySelector(".zoom-rein").addEventListener("click", () => drehZu(mitte(), zoomJetzt() * 2));
  huelle.querySelector(".zoom-raus").addEventListener("click", () => drehZu(mitte(), zoomJetzt() / 2));
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    lauf++;
    proj.scale(BASIS * begrenzt(zoomJetzt() * Math.exp(-e.deltaY * 0.002)));
    zeichne();
  }, { passive: false });

  // Ziehen dreht die Kugel, ungefähr ein Grad je Pixel am Kugelrand (näher herangezoomt entsprechend feiner).
  // Ein Klick ohne Ziehen zoomt auf die Stelle, ein Klick auf einen Punkt wählt die Hochschule und zoomt auf sie.
  let zug = null;
  svg.addEventListener("pointerdown", (e) => {
    if (e.target.tagName === "circle") return;
    zug = [e.clientX, e.clientY, ...proj.rotate(), false];
    lauf++;
    svg.setPointerCapture(e.pointerId);
    svg.classList.add("zieht");
  });
  svg.addEventListener("pointermove", (e) => {
    if (!zug) return;
    if (Math.hypot(e.clientX - zug[0], e.clientY - zug[1]) > 4) zug[4] = true;
    const f = (GROESSE / svg.getBoundingClientRect().width) * 0.25 / zoomJetzt();
    proj.rotate([zug[2] + (e.clientX - zug[0]) * f, Math.max(-80, Math.min(80, zug[3] - (e.clientY - zug[1]) * f))]);
    zeichne();
  });
  const loslassen = () => { zug = null; svg.classList.remove("zieht"); };
  svg.addEventListener("pointerup", (e) => {
    const geklickt = zug && !zug[4];
    loslassen();
    const ort = geklickt && proj.invert(svgPunkt(e));
    if (ort && !ort.some(Number.isNaN)) drehZu(ort, zoomJetzt() * 2);
  });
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
        c.addEventListener("click", () => { waehle(p.name); drehZu([p.lon, p.lat], Math.max(4, zoomJetzt())); });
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
