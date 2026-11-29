// Lokaler Server: liefert die gebaute Astro-Seite aus und hält den API-Schlüssel vom Browser fern.
import http from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import * as ai from "./ai.js";

const DIST = fileURLToPath(new URL("./dist/", import.meta.url));
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };

// Ausgeliefert wird nur, was wirklich im Build liegt; so führt kein Pfad aus dem Ordner heraus.
async function findFile(path) {
  const entries = await readdir(DIST, { recursive: true, withFileTypes: true }).catch(() => []);
  const wanted = path === "/" ? "/index.html" : path;
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name))
    .find((file) => `/${relative(DIST, file).split(sep).join("/")}` === wanted);
}
const MB = 1024 * 1024;

class BadRequest extends Error {}
const need = (ok, message) => { if (!ok) throw new BadRequest(message); };
const text = (value, max = 300) => (typeof value === "string" ? value.slice(0, max) : "");

function cleanProfile(p = {}) {
  need(p && typeof p === "object", "Profil fehlt.");
  need(JSON.stringify(p).length <= 5000, "Profil ist zu lang.");
  return p;
}
const cleanModules = (modules = []) => {
  need(Array.isArray(modules) && modules.length <= 200, "Zu viele Module.");
  return modules.map((m) => ({ name: text(m?.name), ects: Number(m?.ects) || undefined, inhalt: text(m?.inhalt) }));
};

// Je Route: Eingabe prüfen, dann die KI fragen.
const ROUTES = {
  "/api/chat": (client, body) => {
    const { messages } = body;
    need(Array.isArray(messages) && messages.length > 0 && messages.length <= 60, "Der Chat ist zu lang. Bitte starte neu.");
    const clean = messages.map((m) => {
      need(["user", "assistant"].includes(m?.role) && typeof m.content === "string" && m.content, "Ungültige Nachricht.");
      return { role: m.role, content: m.content.slice(0, 4000) };
    });
    need(clean[0].role === "user" && clean.at(-1).role === "user", "Ungültiger Verlauf.");
    return ai.chat(client, { messages: clean, profile: cleanProfile(body.profile) });
  },
  "/api/modules": (client, { pdf }) => {
    // "JVBERi" ist "%PDF-" in Base64.
    need(typeof pdf === "string" && pdf.startsWith("JVBERi") && /^[A-Za-z0-9+/]+=*$/.test(pdf), "Bitte lade eine PDF-Datei hoch.");
    return ai.modules(client, { pdf });
  },
  "/api/research": (client, body) =>
    ai.research(client, { profile: cleanProfile(body.profile), modules: cleanModules(body.modules) }),
  "/api/agreement": (client, body) => {
    const modules = cleanModules(body.modules);
    need(modules.length, "Wähle zuerst Module aus.");
    const uni = { name: text(body.uni?.name), stadt: text(body.uni?.stadt), land: text(body.uni?.land) };
    need(uni.name, "Hochschule fehlt.");
    return ai.agreement(client, { profile: cleanProfile(body.profile), modules, uni });
  },
};

async function readJson(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    need(size <= limit, "Die Datei ist zu groß.");
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    need(body && typeof body === "object", "Ungültige Anfrage.");
    return body;
  } catch {
    throw new BadRequest("Ungültige Anfrage.");
  }
}

function describe(error) {
  if (error instanceof BadRequest) return [400, error.message];
  if (error instanceof ai.AiError) return [502, error.message];
  for (const sdk of [Anthropic, OpenAI]) {
    if (error instanceof sdk.AuthenticationError) return [502, "Der API-Schlüssel ist ungültig."];
    if (error instanceof sdk.RateLimitError) return [429, "Zu viele Anfragen. Bitte warte kurz."];
    if (error instanceof sdk.APIError) return [502, `Die KI-Schnittstelle meldet einen Fehler (${error.status ?? "keine Verbindung"}).`];
  }
  return [500, "Unerwarteter Fehler im Server."];
}

export function createServer({ client } = {}) {
  return http.createServer(async (req, res) => {
    const send = (status, body, type = "application/json") => {
      res.writeHead(status, {
        "content-type": `${type}; charset=utf-8`,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
      });
      res.end(type === "application/json" && typeof body !== "string" && !Buffer.isBuffer(body) ? JSON.stringify(body) : body);
    };
    try {
      // Nur lokale Aufrufe: sonst könnten fremde Webseiten auf Kosten des Schlüssels anfragen.
      const host = req.headers.host ?? "";
      const origin = req.headers.origin;
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (origin && origin !== `http://${host}`)) {
        return send(403, { fehler: "Zugriff nicht erlaubt." });
      }
      const path = req.url.split("?")[0];
      if (req.method === "GET" && path === "/api/status") return send(200, { ki: Boolean(client) });
      if (req.method === "GET") {
        const file = await findFile(path);
        if (file) return send(200, await readFile(file), TYPES[extname(file)] ?? "application/octet-stream");
        if (path === "/") return send(503, { fehler: "Die Seite ist noch nicht gebaut: npm run build" });
      }
      if (req.method === "POST" && Object.hasOwn(ROUTES, path)) {
        if (!req.headers["content-type"]?.startsWith("application/json")) return send(415, { fehler: "JSON erwartet." });
        if (!client) return send(503, { fehler: "KI ist nicht eingerichtet: OPENAI_API_KEY oder ANTHROPIC_API_KEY fehlt." });
        const body = await readJson(req, path === "/api/modules" ? 30 * MB : MB);
        // shortcut: eine lange Anfrage ohne Zwischenstand; ab etwa 5 Minuten Laufzeit auf Job + Abfrage umstellen.
        return send(200, await ROUTES[path](client, body));
      }
      send(404, { fehler: "Nicht gefunden." });
    } catch (error) {
      const [status, fehler] = describe(error);
      if (status >= 500) console.error(error.constructor.name, error.message);
      send(status, { fehler });
    }
  });
}

if (import.meta.main) {
  // shortcut: nur Zugangsdaten aus der Umgebung; für Profile aus `ant auth login` hier erweitern.
  // OpenAI hat Vorrang, wenn beide Schlüssel gesetzt sind.
  const [client, anbieter] = process.env.OPENAI_API_KEY ? [new OpenAI(), "OpenAI"]
    : process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? [new Anthropic(), "Claude"] : [];
  const port = Number(process.env.PORT) || 3210;
  createServer({ client }).listen(port, "127.0.0.1", () => {
    console.log(`http://localhost:${port}  (KI ${client ? `an: ${anbieter}` : "aus, OPENAI_API_KEY oder ANTHROPIC_API_KEY fehlt"})`);
  });
}
