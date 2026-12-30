import { CSP } from "./lib/abgleich.js";

// Nur lokale Aufrufe: sonst könnten fremde Webseiten auf Kosten des Schlüssels anfragen.
export async function onRequest({ request, isPrerendered }, next) {
  if (isPrerendered) return next(); // beim statischen Bauen gibt es keinen Aufrufer
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  const fremd = !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (origin && origin !== `http://${host}`);
  const res = fremd ? Response.json({ fehler: "Zugriff nicht erlaubt." }, { status: 403 }) : await next();
  res.headers.set("x-content-type-options", "nosniff");
  // Beim Entwickeln bettet Vite Stile ein, die CSP würde sie blockieren.
  if (!import.meta.env.DEV) res.headers.set("content-security-policy", `${CSP}; frame-ancestors 'none'`);
  return res;
}
