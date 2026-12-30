// Erkennt aus Studiengang und Freitext, worum es geht. Läuft im Browser; Bereiche und Stichwörter stehen in matching/fokus.json.
import fokus from "../../matching/fokus.json" with { type: "json" };

export const BEREICHE = Object.fromEntries(Object.entries(fokus.bereiche).map(([k, b]) => [k, b.name]));
const suche = (eintraege) => {
  const muster = Object.entries(eintraege).map(([k, e]) => [k, new RegExp(e.woerter)]);
  return (text) => muster.filter(([, m]) => m.test(String(text ?? "").toLowerCase())).map(([k]) => k);
};
export const erkenneBereiche = suche(fokus.bereiche);
// Der Abgleich-Dienst ergänzt Umschreibungen wie „bei Google arbeiten“ (matching/README.md).
export const erkenneZiele = suche(fokus.ziele);

// Der gewählte Fokus geht vor, dann der Freitext, sonst zählt der Studiengang. Mehrere Treffer sind gewollt: Wirtschaftsinformatik ist beides.
export function bereicheVon({ fokus: gewaehlt, wunsch, studiengang }) {
  if (BEREICHE[gewaehlt]) return [gewaehlt];
  const ausText = erkenneBereiche(wunsch);
  return ausText.length ? ausText : erkenneBereiche(studiengang);
}
// Für Kunst und Design gibt es kein offenes Fachranking.
export const mitFachranking = (bereiche) => bereiche.filter((b) => fokus.bereiche[b].listen.length);
