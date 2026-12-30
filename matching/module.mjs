// Schreibt die Module eines Handbuchs nach daten/module.json: node matching/module.mjs handbuch.pdf
import { readFile, writeFile } from "node:fs/promises";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { leseModule } from "../src/lib/modulhandbuch.js";

const pdf = await getDocument({ data: new Uint8Array(await readFile(process.argv[2])) }).promise;
let text = "";
for (let nr = 1; nr <= pdf.numPages; nr++) {
  const inhalt = await (await pdf.getPage(nr)).getTextContent();
  text += inhalt.items.map((t) => t.str + (t.hasEOL ? "\n" : "")).join("") + "\n";
}
const module = leseModule(text);
await writeFile(new URL("daten/module.json", import.meta.url), JSON.stringify(module, null, 1));
console.log(`${module.length} Module`);
