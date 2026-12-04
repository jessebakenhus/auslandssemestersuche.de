// Die API. Der Schlüssel wird zur Laufzeit gelesen und landet nie im Build oder im Browser.
import { getSecret } from "astro:env/server";
import { antworte, makeClient } from "../../lib/api.js";

// shortcut: nur Zugangsdaten aus der Umgebung; für Profile aus `ant auth login` hier erweitern.
const client = makeClient({
  openaiKey: getSecret("OPENAI_API_KEY"),
  anthropicKey: getSecret("ANTHROPIC_API_KEY"),
  anthropicToken: getSecret("ANTHROPIC_AUTH_TOKEN"),
});

export const ALL = ({ request, params }) => antworte(request, params.route, client);
