// Globus für Schritt 4: wird erst beim Umschalten geladen, damit die Liste ohne d3 und Kartendaten startet.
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
  const kugel = huelle.querySelector(".kugel");
  const neu = (tag, klasse, eltern = svg) => {
    const e = document.createElementNS(NS, tag);
    if (klasse) e.setAttribute("class", klasse);
    eltern.append(e);
    return e;
  };
  const wasser = neu("path", "wasser"), netz = neu("path", "netz"), festland = neu("path", "land"), linien = neu("path", "grenzen"), route = neu("path", "route");
  const ebene = neu("g");
  const heimatZeichen = neu("rect", "heimat");
  heimatZeichen.setAttribute("width", 10); heimatZeichen.setAttribute("height", 10);
  const schild = neu("g", "schild");
  const schildRand = neu("rect", "", schild), schildName = neu("text", "", schild), schildZahl = neu("text", "betrag", schild);

  const proj = geoOrthographic().scale(GROESSE / 2 - 14).translate([GROESSE / 2, GROESSE / 2]);
  const pfad = geoPath(proj);
  let punkte = [], kreise = [], heimat = null, gewaehlt = null, gedreht = false;

  const sichtbar = (p) => { const [l, b] = proj.rotate(); return geoDistance([p.lon, p.lat], [-l, -b]) < Math.PI / 2 - 0.01; };
  const setze = (e, werte) => Object.entries(werte).forEach(([k, v]) => e.setAttribute(k, v));

  function zeichne() {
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
      kreise[i].classList.toggle("gewaehlt", p.name === gewaehlt);
    });
    const h = heimat && sichtbar(heimat);
    heimatZeichen.style.display = h ? "" : "none";
    if (h) { const [x, y] = proj([heimat.lon, heimat.lat]); setze(heimatZeichen, { x: x - 5, y: y - 5 }); }
    const ziel = punkte.find((p) => p.name === gewaehlt && p.lon != null);
    route.setAttribute("d", ziel && heimat ? pfad({ type: "LineString", coordinates: [[heimat.lon, heimat.lat], [ziel.lon, ziel.lat]] }) ?? "" : "");
    const s = ziel && sichtbar(ziel);
    schild.style.display = s ? "" : "none";
    if (!s) return;
    const [x, y] = proj([ziel.lon, ziel.lat]);
    schildName.textContent = ziel.name;
    schildZahl.textContent = ziel.netto == null ? "Kosten unbekannt" : euro(ziel.netto);
    const breite = Math.max(schildName.getComputedTextLength(), schildZahl.getComputedTextLength()) + 20;
    // Rechts neben dem Punkt, am rechten Rand links davon, damit das Schild den Punkt nicht verdeckt.
    const links = x + 12 + breite <= GROESSE - 4 ? x + 12 : Math.max(4, x - 12 - breite);
    const oben = Math.min(Math.max(y - 46, 4), GROESSE - 48);
    setze(schildRand, { x: links, y: oben, width: breite, height: 44 });
    setze(schildName, { x: links + 10, y: oben + 18 });
    setze(schildZahl, { x: links + 10, y: oben + 36 });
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

  function waehle(p) {
    gewaehlt = p.name;
    // Mitte zwischen Heimat und Ziel, damit beide auf der Kugel liegen, wenn das geht.
    drehZu(heimat ? geoInterpolate([heimat.lon, heimat.lat], [p.lon, p.lat])(0.5) : [p.lon, p.lat]);
    huelle.querySelectorAll(".globus-liste button").forEach((b) => b.toggleAttribute("aria-current", b.dataset.name === p.name));
    kugel.scrollIntoView({ block: "nearest", behavior: ruhig ? "auto" : "smooth" });
  }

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
    // eintraege: die sichtbaren Zeilen des Rankings ({ uni, kosten }), in derselben Reihenfolge.
    zeige(eintraege, profil) {
      const budget = Number(profil.budget);
      heimat = heimatOrt(profil.hochschule, orte.de);
      punkte = eintraege.map(({ uni, kosten }) => {
        const o = orte.unis[uni.name];
        return { name: uni.name, ort: `${uni.stadt}, ${uni.land}`, partner: uni.weg === "Partner", netto: kosten?.netto ?? null,
          abstand: kosten && budget > 0 ? budget - kosten.netto : null, lon: o?.[0], lat: o?.[1] };
      });
      kreise = punkte.map((p) => {
        const c = document.createElementNS(NS, "circle");
        setze(c, { class: `punkt${p.partner ? " partner" : ""}`, r: 4.5 });
        c.addEventListener("click", () => waehle(p));
        return c;
      });
      ebene.replaceChildren(...kreise);
      if (!gedreht) { drehZu(heimat ? [heimat.lon, heimat.lat] : [10, 30]); gedreht = true; }

      const ohne = punkte.filter((p) => p.lon == null).length;
      huelle.querySelector(".globus-hinweis").textContent = [
        heimat ? `Wege ab ${profil.hochschule}.`
          : profil.hochschule ? `Den Ort von „${profil.hochschule}“ erkenne ich am Namen nicht, deshalb ohne Weg.`
          : "Trag in Schritt 1 deine Hochschule ein, dann zeigt der Globus den Weg dorthin.",
        ohne ? `${ohne} ohne Koordinate (aus der Recherche), nur in der Liste.` : "",
      ].join(" ");
      huelle.querySelector(".globus-liste").replaceChildren(...punkte.map((p, i) => {
        const knopf = document.createElement("button");
        knopf.type = "button";
        knopf.dataset.name = p.name;
        knopf.disabled = p.lon == null;
        knopf.toggleAttribute("aria-current", p.name === gewaehlt);
        const nr = Object.assign(document.createElement("span"), { className: "nr", textContent: String(i + 1) });
        const name = Object.assign(document.createElement("span"), { className: "name", textContent: p.name });
        const unter = Object.assign(document.createElement("small"), { textContent: p.ort });
        if (p.abstand !== null) {
          const ueber = p.abstand < 0;
          unter.append(" · ", Object.assign(document.createElement("span"), {
            className: ueber ? "fehler" : "", textContent: p.abstand === 0 ? "genau im Budget" : `${euro(Math.abs(p.abstand))} ${ueber ? "über" : "unter"} Budget` }));
        }
        const text = document.createElement("span");
        text.append(name, unter);
        const zahl = Object.assign(document.createElement("strong"), { className: "zahl", textContent: p.netto == null ? "–" : euro(p.netto) });
        knopf.append(nr, text, zahl);
        knopf.addEventListener("click", () => waehle(p));
        const li = document.createElement("li");
        li.append(knopf);
        return li;
      }));
      zeichne();
    },
  };
}
