// Ortsnamen vergleichbar machen: ohne Akzente, ß als ss, nur Buchstaben und Ziffern, durch Leerzeichen getrennt.
export const norm = (s) => String(s ?? "").replace(/ß/g, "ss").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Findet den Ort der Heimathochschule: die Stadt, die als ganzes Wort zuerst im Namen steht, bei gleicher Stelle die längere
// („Halle-Wittenberg“ ist Halle, „Frankfurt am Main“ schlägt „Frankfurt“).
export function heimatOrt(hochschule, orte) {
  const text = ` ${norm(hochschule)} `;
  let treffer = null, stelle = Infinity;
  for (const name of Object.keys(orte)) {
    const i = text.indexOf(` ${name} `);
    if (i >= 0 && (i < stelle || (i === stelle && name.length > treffer.length))) [treffer, stelle] = [name, i];
  }
  return treffer && { name: hochschule, lon: orte[treffer][0], lat: orte[treffer][1] };
}
