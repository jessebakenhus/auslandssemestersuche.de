// Prüft Eingaben der API, fragt die KI und übersetzt Fehler in Antworten. Ohne astro:-Importe, damit die Tests es direkt laden.
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import * as ai from "./ai.js";

export const MB = 1024 * 1024;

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
  chat: (client, body) => {
    const { messages } = body;
    need(Array.isArray(messages) && messages.length > 0 && messages.length <= 60, "Der Chat ist zu lang. Bitte starte neu.");
    const clean = messages.map((m) => {
      need(["user", "assistant"].includes(m?.role) && typeof m.content === "string" && m.content, "Ungültige Nachricht.");
      return { role: m.role, content: m.content.slice(0, 4000) };
    });
    need(clean[0].role === "user" && clean.at(-1).role === "user", "Ungültiger Verlauf.");
    return ai.chat(client, { messages: clean, profile: cleanProfile(body.profile) });
  },
  modules: (client, { pdf }) => {
    // "JVBERi" ist "%PDF-" in Base64.
    need(typeof pdf === "string" && pdf.startsWith("JVBERi") && /^[A-Za-z0-9+/]+=*$/.test(pdf), "Bitte lade eine PDF-Datei hoch.");
    return ai.modules(client, { pdf });
  },
  research: (client, body) =>
    ai.research(client, { profile: cleanProfile(body.profile), modules: cleanModules(body.modules) }),
  agreement: (client, body) => {
    const modules = cleanModules(body.modules);
    need(modules.length, "Wähle zuerst Module aus.");
    const uni = { name: text(body.uni?.name), stadt: text(body.uni?.stadt), land: text(body.uni?.land) };
    need(uni.name, "Hochschule fehlt.");
    return ai.agreement(client, { profile: cleanProfile(body.profile), modules, uni });
  },
};

async function readJson(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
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

// OpenAI hat Vorrang, wenn beide Schlüssel gesetzt sind.
export function makeClient({ openaiKey, anthropicKey, anthropicToken }) {
  if (openaiKey) return new OpenAI({ apiKey: openaiKey });
  if (anthropicKey || anthropicToken) return new Anthropic({ apiKey: anthropicKey ?? null, authToken: anthropicToken ?? null });
  return null;
}

export async function antworte(request, route, client) {
  try {
    if (request.method === "GET" && route === "status") return Response.json({ ki: Boolean(client) });
    if (request.method !== "POST" || !Object.hasOwn(ROUTES, route)) return Response.json({ fehler: "Nicht gefunden." }, { status: 404 });
    if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ fehler: "JSON erwartet." }, { status: 415 });
    if (!client) return Response.json({ fehler: "KI ist nicht eingerichtet: OPENAI_API_KEY oder ANTHROPIC_API_KEY fehlt." }, { status: 503 });
    const body = await readJson(request, route === "modules" ? 30 * MB : MB);
    // shortcut: eine lange Anfrage ohne Zwischenstand; ab etwa 5 Minuten Laufzeit auf Job + Abfrage umstellen.
    return Response.json(await ROUTES[route](client, body));
  } catch (error) {
    const [status, fehler] = describe(error);
    if (status >= 500) console.error(error.constructor.name, error.message);
    return Response.json({ fehler }, { status });
  }
}
