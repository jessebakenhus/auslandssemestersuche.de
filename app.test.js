import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import http from "node:http";
import { spawn } from "node:child_process";
import { balken, kosten, mitAnpassungen, mitRaengen, ranking, startGewichte, unterschied, werte, zusammenfuehren } from "./src/lib/ranking.js";
import { bereicheVon, erkenneZiele } from "./src/lib/fokus.js";
import { antworte } from "./src/lib/api.js";
import { heimatOrt } from "./src/lib/karte.js";
import { leseModule, modulFit } from "./src/lib/modulhandbuch.js";

const unis = JSON.parse(await readFile(new URL("./public/unis.json", import.meta.url), "utf8"));
const uni = (name) => unis.find((u) => u.name === name);

test("Kosten und Förderung wie im Ausgangsranking", () => {
  const melbourne = kosten(uni("University of Melbourne"), { promos: true, bafoeg: "ja" });
  assert.deepEqual([melbourne.brutto, melbourne.promos, melbourne.bafoeg, melbourne.netto], [16567, 2250, 6100, 8217]);
  const coimbra = kosten(uni("Universidade de Coimbra"), { promos: true, bafoeg: "nein" });
  assert.deepEqual([coimbra.erasmus, coimbra.promos, coimbra.netto], [2700, 0, 1550]);
  assert.equal(kosten(uni("UC Davis"), { promos: false }).leben, 4800, "ein Quarter sind 3 Monate");
  assert.equal(kosten({ gebuehr: 100 }, {}), null);
});

test("Gewichte ändern die Reihenfolge, nur HSD sieht HSD-Partner", () => {
  const hsd = zusammenfuehren(unis, [], { hochschule: "Hochschule Düsseldorf" });
  const andere = zusammenfuehren(unis, [], { hochschule: "Heinrich-Heine-Universität Düsseldorf" });
  assert.deepEqual([hsd.length, andere.length], [91, 82]);
  const erste = (ziel) => ranking(hsd, { promos: true }, { [ziel]: 5 })[0].uni.name;
  assert.equal(erste("renommee"), "UC Berkeley");
  assert.equal(erste("kosten"), "Istanbul Technical University"); // 1.050 € nach Erasmus
  assert.ok(ranking(hsd, {}, startGewichte()).every((r) => r.passung >= 0 && r.passung <= 100));
  assert.ok(ranking(hsd, {}, {}).every((r) => r.passung === 0));
  const neu = { name: "university of melbourne", fach: 90, quelle: "https://example.org" };
  const gemischt = zusammenfuehren(unis, [neu], {});
  assert.equal(gemischt.length, 82);
  assert.equal(gemischt.find((u) => u.name === "University of Melbourne").fach, 90);
});

test("Fokus: Auswahl vor Freitext vor Studiengang", async () => {
  assert.deepEqual(bereicheVon({ studiengang: "Wirtschaftsinformatik" }).sort(), ["informatik", "wirtschaft"]);
  assert.deepEqual(bereicheVon({ studiengang: "Informatik", wunsch: "Ich möchte eher in die Medizin." }), ["medizin"]);
  assert.deepEqual(bereicheVon({ studiengang: "Informatik", wunsch: "Hauptsache günstig." }), ["informatik"]);
  assert.deepEqual(bereicheVon({ fokus: "recht", studiengang: "Informatik", wunsch: "Medizin" }), ["recht"]);
  for (const profil of [{}, { fokus: "gibt es nicht" }, { studiengang: "Künstliche Intelligenz" }]) assert.ok(!bereicheVon(profil).includes("kunst"));
  assert.deepEqual(erkenneZiele("Es soll günstig sein und der Karriere helfen.").sort(), ["karriere", "kosten"]);
  // Der Beispielsatz im Formular muss auch ohne den Dienst funktionieren.
  const [, beispiel] = (await readFile(new URL("./src/components/Ranking.astro", import.meta.url), "utf8")).match(/name="wunsch"[^>]*placeholder="([^"]+)"/);
  assert.deepEqual(erkenneZiele(beispiel).sort(), ["karriere", "kosten"]);
  assert.deepEqual(erkenneZiele("Ich mag Zahlen und Statistik."), []);
});

test("Fach und Karriereziel ändern das Ranking", async () => {
  const raenge = JSON.parse(await readFile(new URL("./public/raenge.json", import.meta.url), "utf8"));
  assert.ok(Object.keys(raenge.unis).every((name) => uni(name)), "jeder Rang gehört zu einer Hochschule");
  const alle = mitRaengen(unis, raenge);
  const reihe = (profil) => ranking(alle, profil, { staerke: 5 }).slice(0, 5).map((z) => z.uni.name);
  assert.notDeepEqual(reihe({ fokus: "tourismus" }), reihe({ fokus: "informatik" }));
  // Ohne Fach gilt wie bisher alles gleich viel; Karriere zählt nur auf Wunsch.
  assert.deepEqual(startGewichte(), { kosten: 2, renommee: 2, staerke: 0, karriere: 0, sprache: 2, standort: 2, fach: 2 });
  assert.deepEqual(startGewichte([], ["informatik"]), { kosten: 2, renommee: 1, staerke: 3, karriere: 0, sprache: 2, standort: 2, fach: 2 });
  assert.equal(startGewichte(["karriere"], ["kunst"]).karriere, 4);
  assert.equal(startGewichte([], ["kunst"]).staerke, 0, "für Kunst gibt es kein Fachranking");
  // In keiner Liste ist 0, unbekannt ist neutral.
  const profil = { studiengang: "Informatik" };
  const w = (angaben) => { const { renommee, staerke, karriere } = werte(angaben, profil); return [renommee, staerke, karriere]; };
  assert.deepEqual(w({ rang: null, karriere: null, faecher: null }), [0, 0, 0]);
  assert.deepEqual(w({}), [null, null, null]);
  assert.deepEqual(w({ rang: [1, 1, 2, 7], karriere: 1, faecher: { informatik: [1, 1, 1, 3] } }), [1, 1, 1]);
});

test("Rechenweg: Punkte ergeben die Passung, der Maßstab auf der Seite stimmt", () => {
  const liste = ranking(unis, {}, startGewichte(["kosten"]));
  for (const { beitraege, passung } of liste) assert.equal(Math.round(beitraege.reduce((s, b) => s + b.punkte, 0)), passung);
  const vorn = liste[0], hinten = liste.at(-1), u = unterschied(vorn, hinten);
  assert.equal(u.abstand, vorn.passung - hinten.passung);
  assert.ok(vorn.beitraege.every((b, i) => b.punkte - hinten.beitraege[i].punkte <= u.punkte));
  assert.equal(unterschied(vorn, vorn), null);
  // Zahlen aus MASSSTAB
  const wert = (k, angaben) => { const w = werte(angaben, {})[k]; return Math.round(w * 100); };
  const teuer = (gebuehr) => wert("kosten", { gebuehr, leben: 0, flug: 0 });
  assert.deepEqual([teuer(0), teuer(10000), teuer(20000)], [100, 50, 0]);
  assert.deepEqual(["1", "100", "1500", "–"].map((the) => wert("renommee", { the })), [100, 37, 0, 0]);
  assert.equal(wert("renommee", { the: "100", theHinweis: "Rang des Hauptcampus Perth" }), 22);
  assert.deepEqual([1, 4.5].map((sprachnote) => wert("sprache", { sprachnote })), [100, 0]);
  assert.deepEqual([1, 6].map((standort) => wert("standort", { standort })), [100, 0]);
});

test("Eigene Kosten und weitere Förderung", () => {
  const name = "University of Melbourne", vorher = kosten(uni(name), {});
  const angepasst = mitAnpassungen(unis, { [name]: { flug: uni(name).flug + 500 } });
  const melbourne = angepasst.find((u) => u.name === name);
  assert.equal(kosten(melbourne, {}).netto, vorher.netto + 500);
  assert.equal(melbourne.original, uni(name));
  assert.equal(angepasst.filter((u) => u.original).length, 1);
  assert.equal(kosten(uni(name), { stipendium: "1500" }).netto, vorher.netto - 1500);
  for (const stipendium of ["", "-100", undefined]) assert.equal(kosten(uni(name), { stipendium }).netto, vorher.netto);
  assert.equal(kosten(uni(name), { stipendium: "99999" }).netto, 0);
  // Fehlende Angaben lassen sich ergänzen.
  const luecke = [{ name: "X", gebuehr: 100, leben: 200 }];
  assert.equal(kosten(mitAnpassungen(luecke, { X: { flug: 50 } })[0], {}).netto, 1150);
});

test("Kostenbalken und Budgetmarke", () => {
  const k = { netto: 5000, brutto: 8000 };
  assert.deepEqual(balken(k, 6000, 20000), { anteil: 25, foerderung: 15, marke: 30, abstand: 1000 });
  assert.equal(balken(k, 4000, 20000).abstand, -1000);
  assert.deepEqual(balken(k, 0, 8000), { anteil: 62.5, foerderung: 37.5, marke: null, abstand: null });
});

// Ruft die API-Route direkt auf, ohne Server.
function start(t, { client = null } = {}) {
  const post = (path, body, headers = {}) => antworte(new Request(`http://localhost${path}`, {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body),
  }), path.replace("/api/", ""), client);
  return { post };
}

// Attrappe der API: liefert der Reihe nach vorbereitete Antworten.
function fake(...answers) {
  const calls = [];
  const stream = (params) => {
    calls.push(structuredClone(params));
    return { finalMessage: async () => answers.shift() };
  };
  return { calls, client: { beta: { messages: { stream } } } };
}
const say = (text, stop_reason = "end_turn", extra = []) => ({ stop_reason, content: [...extra, { type: "text", text }] });
const searched = { type: "web_search_tool_result", content: [] };

test("Server: Dateien, fremde Aufrufe, KI aus", async (t) => {
  // Der gebaute Astro-Server, ohne Schlüssel aus der Umgebung.
  const port = 3290;
  const env = { ...process.env, HOST: "127.0.0.1", PORT: String(port), OPENAI_API_KEY: "", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" };
  const server = spawn(process.execPath, ["dist/server/entry.mjs"], { env, stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => server.kill());
  await new Promise((ok) => server.stdout.on("data", (d) => String(d).includes(`:${port}`) && ok()));
  const url = `http://127.0.0.1:${port}`;
  const post = (path, body, headers = {}) =>
    fetch(url + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

  const seite = await fetch(url + "/");
  assert.match(seite.headers.get("content-security-policy"), /default-src 'self'/);
  const html = await seite.text();
  assert.doesNotMatch(html, /<script(?![^>]*\s(?:src=|type="application\/ld\+json"))|<style|\sstyle=/, "die CSP verbietet Eingebettetes");
  const skript = await fetch(url + html.match(/src="(\/_astro\/[^"]+\.js)"/)[1]);
  assert.match(skript.headers.get("content-type"), /^text\/javascript/);
  assert.equal((await fetch(url + "/.env")).status, 404);
  // fetch kürzt ".." selbst weg, deshalb der rohe Aufruf.
  for (const path of ["/../package.json", "/_astro/../../package.json", "/%2e%2e/package.json"]) {
    const status = await new Promise((ok) => http.get(url, { path }, (r) => ok(r.statusCode)));
    assert.equal(status, 404, path);
  }
  assert.deepEqual(await (await fetch(url + "/api/status")).json(), { ki: false });
  assert.equal((await post("/api/research", {})).status, 503);
  assert.equal((await post("/api/research", {}, { origin: "https://boese.example" })).status, 403);
  assert.equal((await post("/api/research", {}, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post("/api/unbekannt", {})).status, 404);
  const fremderHost = await new Promise((ok) => http.get(url, { headers: { host: "boese.example" } }, (r) => ok(r.statusCode)));
  assert.equal(fremderHost, 403);
});

test("GitHub Pages: statisch, ohne KI und ohne Eingebettetes", async () => {
  const html = await readFile(new URL("./dist-pages/index.html", import.meta.url), "utf8");
  assert.match(html, /<body class="ohne-ki"/);
  assert.match(html, /<details class="recherche" data-nur-ki/, "die KI-Recherche ist ausgeblendet");
  assert.match(html, /http-equiv="content-security-policy"/);
  assert.doesNotMatch(html, /<script(?![^>]*\s(?:src=|type="application\/ld\+json"))|<style|\sstyle=/, "die CSP verbietet Eingebettetes");
  // Für Suchmaschinen
  assert.match(html, /<meta name="description" content="[^"]{80,160}">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/auslandssemestersuche\.de\/">/);
  const daten = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(daten["@type"], "WebApplication");
  const robots = await readFile(new URL("./dist-pages/robots.txt", import.meta.url), "utf8");
  assert.match(robots, /Sitemap: https:\/\/auslandssemestersuche\.de\/sitemap\.xml/);
  assert.match(await readFile(new URL("./dist-pages/sitemap.xml", import.meta.url), "utf8"), /<loc>https:\/\/auslandssemestersuche\.de\/<\/loc>/);
});

test("Recherche: setzt nach pause_turn fort und liest JSON", async (t) => {
  const { client, calls } = fake(
    say("Teil 1 ", "pause_turn", [searched]),
    say("Teil 2"),
    say('{"hochschulen":[]}'),
  );
  const { post } = start(t, { client });
  const res = await post("/api/research", { profile: {}, modules: [{ name: "Mathe" }] });
  assert.deepEqual(await res.json(), { hochschulen: [] });
  assert.equal(calls.length, 3);
  assert.equal(calls[1].messages.at(-1).role, "assistant");
  assert.equal(calls[2].messages[0].content, "Teil 1 Teil 2");
  assert.equal(calls[0].model, "claude-opus-5-5");
  assert.ok(calls[0].tools && !calls[0].output_config.format);
  assert.ok(!calls[2].tools && calls[2].output_config.format);
});

test("OpenAI: Recherche mit Websuche", async (t) => {
  const calls = [];
  const antworten = [
    { status: "completed", output: [{ type: "web_search_call", status: "completed" }, { type: "message", content: [{ type: "output_text", text: "Notizen" }] }] },
    { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: '{"hochschulen":[]}' }] }] },
    { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "nein" }] }] },
  ];
  const client = { responses: { create: async (params) => { calls.push(structuredClone(params)); return antworten.shift(); } } };
  const { post } = start(t, { client });
  assert.deepEqual(await (await post("/api/research", { profile: {}, modules: [] })).json(), { hochschulen: [] });
  assert.deepEqual(calls[0].tools, [{ type: "web_search" }]);
  assert.ok(!calls[0].text && calls[1].text.format.type === "json_schema" && !calls[1].tools);
  assert.equal(calls[1].input[0].content, "Notizen");
  assert.equal((await post("/api/research", { profile: {}, modules: [] })).status, 502, "Ablehnung wird gemeldet");
});

test("Fehlerfälle: keine Suche, Ablehnung, falsche Eingaben", async (t) => {
  const { client, calls } = fake(say("aus dem Gedächtnis"), say("", "refusal"), say("Notizen", "end_turn", [searched]), say("kein JSON"));
  const { post } = start(t, { client });
  const agreement = { profile: {}, modules: [{ name: "Mathe" }], uni: { name: "X" } };
  assert.equal((await post("/api/research", {})).status, 502);
  assert.equal((await post("/api/agreement", agreement)).status, 502);
  assert.equal((await post("/api/research", {})).status, 502, "kein JSON");
  assert.equal((await post("/api/agreement", { modules: [], uni: { name: "X" } })).status, 400);
  for (const weg of ["chat", "modules"]) assert.equal((await post(`/api/${weg}`, {})).status, 404, `${weg} läuft ohne KI`);
  assert.equal(calls.length, 4, "ungültige Eingaben erreichen die KI nicht");
});

test("Globus: jede Hochschule hat einen Ort, die Heimat steckt im Namen", async () => {
  const orte = JSON.parse(await readFile(new URL("./public/orte.json", import.meta.url), "utf8"));
  assert.deepEqual(unis.filter((u) => !orte.unis[u.name]).map((u) => u.name), [], "npm run karte nach Änderungen an unis.json");
  const stadt = (name) => { const o = heimatOrt(name, orte.de); return o && [Math.round(o.lon), Math.round(o.lat)]; };
  assert.deepEqual(stadt("Hochschule Düsseldorf"), [7, 51]);
  assert.deepEqual(stadt("LMU München"), [12, 48]);
  assert.deepEqual(stadt("Justus-Liebig-Universität Gießen"), [9, 51]);
  assert.deepEqual(stadt("Martin-Luther-Universität Halle-Wittenberg"), [12, 51], "die zuerst genannte Stadt zählt");
  assert.equal(heimatOrt("KIT", orte.de), null);
  assert.equal(heimatOrt("", orte.de), null);
});

test("Kursabgleich: Hochschulen heißen wie im Ranking, ohne Adresse bleibt er aus", async () => {
  const lies = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
  const namen = (await lies("./public/unis.json")).map((u) => u.name);
  for (const uni of Object.keys(await lies("./matching/hochschulen.json"))) assert.ok(namen.includes(uni), uni);
  if (process.env.PUBLIC_ABGLEICH_URL) return;
  assert.doesNotMatch(await readFile(new URL("./dist-pages/index.html", import.meta.url), "utf8"), /connect-src/);
  assert.doesNotMatch(await readFile(new URL("./dist-pages/datenschutz/index.html", import.meta.url), "utf8"), /Kursvorschläge/);
});

test("Modul-Fit zählt nur Module mit Kurs", () => {
  const module = [{ name: "Mathe", ects: 5 }, { name: "Web", ects: 7.5 }, { name: "Ohne ECTS" }];
  assert.deepEqual(modulFit(module), { module: 3, gefunden: 0, noetig: 12.5, abgedeckt: 0 });
  const kurse = { Mathe: { kurs: "Calculus", ects: 6 }, Web: { kurs: " ", ects: 7 }, "Ohne ECTS": { kurs: "Art" }, Abgewaehlt: { kurs: "X", ects: 9 } };
  assert.deepEqual(modulFit(module, kurse), { module: 3, gefunden: 2, noetig: 12.5, abgedeckt: 6 });
});

test("Modulhandbuch: Module mit Regeln erkennen", () => {
  // Aufbau wie im DAISY-Handbuch der HSD, gekürzt.
  const beschreibung = `Im vierten und fünften Semester werden vier Vertiefungsmodule im Gesamtumfang von
20 ECTS belegt.
HS Düsseldorf, FB Medien Modulhandbuch B. Sc. DAISY Seite 11 von 147
D1.1: Einführung in Intelligente Systeme
Kennnummer
D1.1
Credit
Points
7
Studiensemester
1. Sem.
Dauer
1 Semester
3 Inhalte
Einführung in die praktische Informatik mit Übersicht grund-
legender Technologien.
4 Lehr und Lernformen
PF 1.3 Digital Health: Ethische Perspektiven digitaler
Gesundheitslösungen
Kennnummer
PF 1.3
Credit Points
5 CP
Studi-
ense-
mester
5
Dauer
1 Semester
Modulbezeichnung: Projekt
ECTS-Punkte: 7,5`;
  assert.deepEqual(leseModule(beschreibung), [
    { name: "Einführung in Intelligente Systeme", ects: 7, semester: "1", inhalt: "Einführung in die praktische Informatik mit Übersicht grundlegender Technologien." },
    { name: "Digital Health: Ethische Perspektiven digitaler Gesundheitslösungen", ects: 5, semester: "5", inhalt: undefined },
    { name: "Projekt", ects: 7.5, semester: undefined, inhalt: undefined },
  ]);
  assert.deepEqual(leseModule("Formal:\n30 ECTS\nWebtechnologien 5 ECTS"), [], "Fließtext und Tabellenzeilen sind keine Module");
});
