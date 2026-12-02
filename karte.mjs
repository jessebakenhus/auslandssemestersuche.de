// Erzeugt die Daten für den Globus: public/orte.json (Koordinaten) und public/welt.json (Ländergrenzen).
// Koordinaten: GeoNames (CC BY 4.0) über all-the-cities. Grenzen: Natural Earth (gemeinfrei) über world-atlas.
// Aufruf: npm run karte
import { readFile, writeFile, copyFile } from "node:fs/promises";
import cities from "all-the-cities";
import { norm } from "./src/lib/karte.js";

const ISO = { Australien: "AU", Neuseeland: "NZ", USA: "US", Kanada: "CA", Singapur: "SG", Spanien: "ES", Großbritannien: "GB", "Sri Lanka": "LK",
  Österreich: "AT", Irland: "IE", Griechenland: "GR", Niederlande: "NL", Japan: "JP", Türkei: "TR", Thailand: "TH", VAE: "AE", Norwegen: "NO",
  Frankreich: "FR", Vietnam: "VN", Island: "IS", Malaysia: "MY", Finnland: "FI", Portugal: "PT", Italien: "IT", Südkorea: "KR", Deutschland: "DE" };
// Deutsche Namen auf die Schreibweise in GeoNames; „London (Egham)“ liegt in Egham.
const NAME = { Singapur: "Singapore", Mailand: "Milan", "Ho-Chi-Minh-Stadt": "Ho Chi Minh City", "London (Egham)": "Egham", "New York": "New York City" };
const rund = (c) => c.loc.coordinates.map((v) => Math.round(v * 1000) / 1000);

// Größter Ort dieses Namens im Land; „(NY)“ grenzt in den USA auf den Bundesstaat ein.
export function ort(stadt, land) {
  let name = NAME[stadt] ?? stadt.split("/")[0];
  const staat = name.match(/\(([A-Z]{2})\)/)?.[1];
  const gleich = (s) => norm(s).replace(/^saint /, "st ");
  name = gleich(name.replace(/\s*\(.*\)/, ""));
  const c = cities.filter((c) => c.country === ISO[land] && gleich(c.name) === name && (!staat || c.adminCode === staat))
    .sort((a, b) => b.population - a.population)[0];
  return c && { lon: rund(c)[0], lat: rund(c)[1] };
}

if (import.meta.main) {
  const unis = JSON.parse(await readFile(new URL("./public/unis.json", import.meta.url), "utf8"));
  const fehlt = [];
  const uniOrte = Object.fromEntries(unis.map((u) => {
    const o = ort(u.stadt, u.land);
    if (!o) fehlt.push(`${u.name} (${u.stadt}, ${u.land})`);
    return [u.name, o && [o.lon, o.lat]];
  }).filter(([, o]) => o));
  // Deutsche Städte ab 20.000 Einwohnern für die Heimathochschule, auch kurz („Frankfurt“ für „Frankfurt am Main“).
  const de = {};
  const alias = { Munich: "München" };
  for (const c of cities.filter((c) => c.country === "DE" && c.population >= 20000).sort((a, b) => a.population - b.population)) {
    const kurz = c.name.split(/ \(| am | an der | in der | in | im /)[0];
    for (const n of new Set([c.name, kurz, alias[c.name]].filter(Boolean))) de[norm(n)] = rund(c);
  }
  await writeFile(new URL("./public/orte.json", import.meta.url), JSON.stringify({ quelle: "GeoNames (CC BY 4.0)", unis: uniOrte, de }));
  await copyFile(new URL("./node_modules/world-atlas/countries-110m.json", import.meta.url), new URL("./public/welt.json", import.meta.url));
  console.log(`orte.json: ${Object.keys(uniOrte).length} von ${unis.length} Hochschulen, ${Object.keys(de).length} deutsche Ortsnamen`);
  if (fehlt.length) console.log("Ohne Treffer:", fehlt);
}
