#!/usr/bin/env node
/**
 * Compiles the template library.
 *
 *   templates/src/<shelf>/<id>.md      one template each (---json header + body)
 *   templates/partials/<name>.md       shared text, included with {{> name}}
 *   templates/partials/fieldsets.json  shared field groups, included with "fieldSets": ["name"]
 *
 * Output (served as static files, never bundled into the Worker):
 *   public/doc-templates/index.json    catalogue for the gallery
 *   public/doc-templates/t/<id>.md     expanded template, fetched when opened
 *
 * One small exception, because the public guides must have these formats in their first HTML:
 *   src/lib/guides/board-formats.json  the expanded text of the GUIDE_FORMATS below, and nothing else
 *
 * Run: node scripts/build-templates.mjs   (add --check to fail if output is stale)
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const srcDir = path.join(root, "templates/src");
const partialDir = path.join(root, "templates/partials");
const outDir = path.join(root, "public/doc-templates");
const guideFile = path.join(root, "src/lib/guides/board-formats.json");
const GUIDE_FORMATS = ["br-allotment", "br-esop-plan", "br-esop-grant", "br-additional-director", "br-director-resignation", "br-bank-account", "br-change-signatories"];
const check = process.argv.includes("--check");

const fieldsets = JSON.parse(fs.readFileSync(path.join(partialDir, "fieldsets.json"), "utf8"));
const partials = Object.fromEntries(
  fs
    .readdirSync(partialDir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => [f.replace(/\.md$/, ""), fs.readFileSync(path.join(partialDir, f), "utf8").replace(/\s+$/, "")]),
);

function expandPartials(body, depth = 0) {
  if (depth > 4) throw new Error("Partials nest too deeply.");
  return body.replace(/\{\{>\s*([\w-]+)\s*\}\}/g, (_, name) => {
    if (!(name in partials)) throw new Error(`Unknown partial: ${name}`);
    return expandPartials(partials[name], depth + 1);
  });
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith(".md") ? [p] : [];
  });
}

const files = walk(srcDir).sort();
const index = [];
const outputs = new Map();
const seen = new Set();

for (const file of files) {
  const raw = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const m = /^---json\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  if (!m) throw new Error(`${file}: missing ---json header`);
  const meta = JSON.parse(m[1]);
  const shelf = path.basename(path.dirname(file));
  const id = path.basename(file, ".md");
  if (seen.has(id)) throw new Error(`Duplicate template id ${id}`);
  seen.add(id);

  const fields = [];
  for (const set of meta.fieldSets ?? []) {
    if (!fieldsets[set]) throw new Error(`${id}: unknown fieldSet ${set}`);
    fields.push(...fieldsets[set]);
  }
  for (const f of meta.fields ?? []) {
    const at = fields.findIndex((x) => x.key === f.key);
    if (at >= 0) fields[at] = { ...fields[at], ...f };
    else fields.push(f);
  }
  const header = { ...meta, id, shelf, fields };
  delete header.fieldSets;
  const body = expandPartials(m[2]).replace(/\s+$/, "") + "\n";
  outputs.set(`t/${id}.md`, `---json\n${JSON.stringify(header)}\n---\n${body}`);
  const { fields: _f, ...card } = header;
  index.push({ ...card, fieldCount: fields.length });
}

index.sort((a, b) => a.shelf.localeCompare(b.shelf) || Number(b.popular ?? false) - Number(a.popular ?? false) || a.title.localeCompare(b.title));
outputs.set("index.json", JSON.stringify({ version: 1, count: index.length, templates: index }) + "\n");

const guideFormats = GUIDE_FORMATS.map((id) => {
  const text = outputs.get(`t/${id}.md`);
  if (!text) throw new Error(`Guide format ${id} has no template.`);
  return [id, text];
});

let stale = 0;
const targets = [...outputs].map(([rel, content]) => [path.join(outDir, rel), content]);
targets.push([guideFile, JSON.stringify(Object.fromEntries(guideFormats), null, 2) + "\n"]);
for (const [target, content] of targets) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
  if (current === content) continue;
  stale++;
  if (!check) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
}
// Remove outputs whose source is gone.
const tDir = path.join(outDir, "t");
if (fs.existsSync(tDir)) {
  for (const f of fs.readdirSync(tDir)) {
    if (!outputs.has(`t/${f}`)) {
      stale++;
      if (!check) fs.unlinkSync(path.join(tDir, f));
    }
  }
}

if (check && stale) {
  console.error(`Template library is out of date (${stale} files). Run: node scripts/build-templates.mjs`);
  process.exit(1);
}
console.log(`Templates: ${index.length} compiled${check ? " (up to date)" : stale ? `, ${stale} files written` : ", nothing changed"}.`);
