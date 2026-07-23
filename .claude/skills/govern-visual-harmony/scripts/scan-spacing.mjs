#!/usr/bin/env node
// scan-spacing.mjs — deterministic spacing-scale / magic-number census for the
// govern-visual-harmony skill (Mode B measurement). Read-only. Node built-ins only.
//
// It reads the spacing ladder from a tokens.css, scans CSS/TSX surfaces, and
// classifies every `px` in a geometry declaration as on-scale / magic / exempt,
// plus a var() tokenization rate and a type-scale check. Output is JSON to
// stdout (and, with --out, a report.json + summary.md), with a human summary on
// stderr.
//
// Usage:
//   node scan-spacing.mjs --tokens src/generated/tokens.css \
//     --scan "src/styles.css,src" --out /tmp/harmony [--exempt 44,72] \
//     [--strict] [--top 20]
//
// It never edits anything. Repairs are for build-branded-react-app.

import fs from "node:fs";
import path from "node:path";

// ---------- args ----------
function parseArgs(argv) {
  const a = { tokens: "src/generated/tokens.css", scan: "src/styles.css,src", out: null, exempt: [], strict: false, top: 20 };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--tokens") a.tokens = argv[++i];
    else if (k === "--scan") a.scan = argv[++i];
    else if (k === "--out") a.out = argv[++i];
    else if (k === "--exempt") a.exempt = argv[++i].split(",").map((s) => Number.parseFloat(s.trim())).filter((n) => !Number.isNaN(n));
    else if (k === "--strict") a.strict = true;
    else if (k === "--top") a.top = Number.parseInt(argv[++i], 10) || 20;
    else if (k === "--help" || k === "-h") { printHelp(); process.exit(0); }
  }
  return a;
}
function printHelp() {
  process.stderr.write(`scan-spacing.mjs — spacing-scale / magic-number census (read-only)\n\n` +
    `  --tokens <file>   tokens.css to read the --space-* ladder from (default src/generated/tokens.css)\n` +
    `  --scan <csv>      files/dirs/globs to scan (default "src/styles.css,src")\n` +
    `  --out <dir>       also write report.json + summary.md there\n` +
    `  --exempt <csv>    extra px values to treat as exempt (default: 44 tap-target)\n` +
    `  --strict          do not exempt 2px (treat as spacing)\n` +
    `  --top <n>         how many magic values to enumerate (default 20)\n`);
}

// ---------- property taxonomy ----------
const SPACING = new Set([
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left", "padding-inline", "padding-block",
  "padding-inline-start", "padding-inline-end", "padding-block-start", "padding-block-end",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left", "margin-inline", "margin-block",
  "margin-inline-start", "margin-inline-end", "margin-block-start", "margin-block-end",
  "gap", "row-gap", "column-gap", "grid-gap",
  "top", "right", "bottom", "left", "inset", "inset-inline", "inset-block",
  "inset-inline-start", "inset-inline-end", "inset-block-start", "inset-block-end",
]);
const SIZING = new Set([
  "width", "height", "min-width", "min-height", "max-width", "max-height",
  "inline-size", "block-size", "min-inline-size", "min-block-size", "max-inline-size", "max-block-size",
  "flex-basis", "basis", "grid-template-columns", "grid-template-rows", "grid-auto-columns", "grid-auto-rows",
]);
const RADIUS = new Set(["border-radius", "border-top-left-radius", "border-top-right-radius", "border-bottom-left-radius", "border-bottom-right-radius"]);
const BORDER = new Set(["border", "border-width", "border-top", "border-right", "border-bottom", "border-left",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "outline", "outline-width", "stroke-width"]);
const TYPE = new Set(["font-size", "line-height", "letter-spacing", "word-spacing"]);
const ELEVATION = new Set(["box-shadow", "-webkit-box-shadow", "text-shadow", "filter", "backdrop-filter", "-webkit-backdrop-filter"]);
const BACKGROUND = new Set(["background", "background-size", "background-position", "mask", "mask-size", "-webkit-mask", "-webkit-mask-size"]);

function categoryOf(prop) {
  if (SPACING.has(prop)) return "SPACING";
  if (SIZING.has(prop)) return "SIZING";
  if (RADIUS.has(prop)) return "RADIUS";
  if (BORDER.has(prop)) return "BORDER";
  if (TYPE.has(prop)) return "TYPE";
  if (ELEVATION.has(prop)) return "ELEVATION";
  if (BACKGROUND.has(prop)) return "BACKGROUND";
  return null; // ignore everything else (transform/color/etc.)
}

// ---------- token parsing ----------
function readTokens(file) {
  const scale = []; // --space-* px values, ascending
  const scaleToken = new Map(); // px -> --space-N
  const typeScale = new Set(); // --text-* px values
  const pxTokens = new Map(); // px value -> [token names] (any single-px token)
  let module = 72;
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { return { scale, scaleToken, typeScale, pxTokens, module, ok: false }; }
  const re = /(--[\w-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(text))) {
    const name = m[1];
    const val = m[2].trim();
    const lead = val.match(/^-?\d*\.?\d+px\b/); // token whose value is a single px measure
    if (lead) {
      const px = Number.parseFloat(lead[0]);
      if (!pxTokens.has(px)) pxTokens.set(px, []);
      pxTokens.get(px).push(name);
      if (/^--space-\d/.test(name)) { scale.push(px); scaleToken.set(px, name); }
      if (/^--text-/.test(name)) typeScale.add(px);
    }
  }
  scale.sort((x, y) => x - y);
  return { scale, scaleToken, typeScale, pxTokens, module, ok: true };
}

// ---------- file discovery ----------
const CODE_EXT = new Set([".css", ".scss", ".tsx", ".ts", ".jsx", ".js"]);
const SKIP_DIR = new Set(["node_modules", "dist", ".git", ".identity-build", ".openai", "coverage", "build"]);

function walkDir(dir, acc) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (e.isDirectory()) { if (!SKIP_DIR.has(e.name)) walkDir(path.join(dir, e.name), acc); }
    else if (CODE_EXT.has(path.extname(e.name))) acc.push(path.join(dir, e.name));
  }
}
function globToRegExp(glob) {
  let re = "^";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") { if (glob[i + 1] === "*") { re += ".*"; i++; } else re += "[^/]*"; }
    else if (".+^${}()|[]\\".includes(c)) re += "\\" + c;
    else if (c === "?") re += ".";
    else re += c;
  }
  return new RegExp(re + "$");
}
function resolveTargets(scanCsv, excludeFile) {
  const out = new Set();
  const excludeAbs = excludeFile ? path.resolve(excludeFile) : null;
  for (const raw of scanCsv.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (raw.includes("*")) {
      const base = raw.slice(0, raw.indexOf("*")).replace(/[^/]*$/, "") || ".";
      const rx = globToRegExp(raw);
      const acc = [];
      walkDir(base, acc);
      for (const f of acc) if (rx.test(f)) out.add(path.resolve(f));
      continue;
    }
    let st;
    try { st = fs.statSync(raw); } catch { continue; }
    if (st.isDirectory()) { const acc = []; walkDir(raw, acc); for (const f of acc) out.add(path.resolve(f)); }
    else if (CODE_EXT.has(path.extname(raw))) out.add(path.resolve(raw));
  }
  // never scan the tokens source or generated output as an "offender" surface
  const list = [...out].filter((f) => f !== excludeAbs && !/[/\\]generated[/\\]/.test(f));
  list.sort();
  return list;
}

// ---------- scanning ----------
function blankComments(text) {
  // preserve length + newlines so line numbers stay valid
  return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}
function normalizeProp(p) {
  // camelCase (JS object styles) -> kebab-case; lowercase
  return p.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
}
const DECL_RE = /(?:^|[;{}\n,])\s*['"]?(-{0,2}[a-zA-Z][a-zA-Z-]*)['"]?\s*:\s*([^;{}\n]*)/g;
const PX_RE = /-?\d*\.?\d+px/g;
const VAR_RE = /var\(\s*(--[\w-]+)/g;

function lineAt(text, idx) {
  let line = 1;
  for (let i = 0; i < idx && i < text.length; i++) if (text[i] === "\n") line++;
  return line;
}

function main() {
  const args = parseArgs(process.argv);
  const exemptSet = new Set([0, 1, ...(args.strict ? [] : [2]), 44, ...args.exempt]);
  const tok = readTokens(args.tokens);
  if (!tok.ok) process.stderr.write(`warning: could not read tokens from ${args.tokens}; scale checks limited\n`);
  const scaleSet = new Set(tok.scale);
  const module = tok.module;
  const files = resolveTargets(args.scan, args.tokens);

  // accumulators
  let declarations = 0, pxOccurrences = 0;
  const spacing = { varRefs: 0, onScaleLiterals: 0, magic: 0, exempt: 0 };
  const magicMap = new Map(); // value -> { count, samples:[], cats:{} }
  const rawTokenizableTokens = new Map(); // value -> {count, tokens}
  const typeStat = { onScale: 0, magic: 0, offenders: new Map() };
  const moduleMultiples = new Set();
  const byFile = new Map();

  const nearestStep = (v) => {
    if (!tok.scale.length) return null;
    let best = tok.scale[0];
    for (const s of tok.scale) if (Math.abs(s - v) < Math.abs(best - v)) best = s;
    return { step: best, token: tok.scaleToken.get(best) || null, delta: +(v - best).toFixed(2) };
  };

  for (const abs of files) {
    let text;
    try { text = fs.readFileSync(abs, "utf8"); } catch { continue; }
    const rel = path.relative(process.cwd(), abs);
    const clean = blankComments(text);
    const fstat = byFile.get(rel) || { magic: 0, onScaleLiterals: 0, varRefs: 0 };
    let m;
    DECL_RE.lastIndex = 0;
    while ((m = DECL_RE.exec(clean))) {
      const prop = normalizeProp(m[1]);
      const cat = categoryOf(prop);
      if (!cat) continue;
      const value = m[2];
      declarations++;
      const isSpaceLike = cat === "SPACING" || cat === "SIZING";

      // count var() token references in geometry declarations
      if (isSpaceLike) {
        let vm; VAR_RE.lastIndex = 0;
        while ((vm = VAR_RE.exec(value))) { spacing.varRefs++; fstat.varRefs++; }
      }

      // extract px literals
      let pm; PX_RE.lastIndex = 0;
      while ((pm = PX_RE.exec(value))) {
        const signed = Number.parseFloat(pm[0]);
        const v = Math.abs(signed);
        pxOccurrences++;
        const lineNo = lineAt(clean, m.index + m[0].indexOf(pm[0], m[0].indexOf(":")));

        if (cat === "TYPE" && prop === "font-size") {
          if (tok.typeScale.has(v)) typeStat.onScale++;
          else { typeStat.magic++; const e = typeStat.offenders.get(v) || { count: 0, samples: [] };
            e.count++; if (e.samples.length < 4) e.samples.push(`${rel}:${lineNo}`); typeStat.offenders.set(v, e); }
          continue;
        }
        if (cat === "BACKGROUND") { if (v === module || v % module === 0) moduleMultiples.add(v); continue; }
        if (!isSpaceLike) continue; // RADIUS/BORDER/ELEVATION/other TYPE: not spacing adherence

        // SPACING / SIZING literal classification
        if (v === 0 || exemptSet.has(v)) { spacing.exempt++; continue; }
        if (v === module || (v > module && v % module === 0)) { spacing.exempt++; moduleMultiples.add(v); continue; }
        if (scaleSet.has(v)) {
          spacing.onScaleLiterals++; fstat.onScaleLiterals++;
          const nonSpace = (tok.pxTokens.get(v) || []).filter((n) => !/^--space-/.test(n));
          if (nonSpace.length) { /* on-scale, ignore cross-token noise */ }
          continue;
        }
        // magic
        spacing.magic++; fstat.magic++;
        const e = magicMap.get(v) || { count: 0, samples: [], cats: {} };
        e.count++; e.cats[cat] = (e.cats[cat] || 0) + 1;
        if (e.samples.length < 6) e.samples.push(`${rel}:${lineNo}`);
        magicMap.set(v, e);
        const alsoToken = (tok.pxTokens.get(v) || []).filter((n) => !/^--space-/.test(n));
        if (alsoToken.length) { const r = rawTokenizableTokens.get(v) || { count: 0, tokens: alsoToken }; r.count++; rawTokenizableTokens.set(v, r); }
      }
    }
    byFile.set(rel, fstat);
  }

  const spaceDenom = spacing.onScaleLiterals + spacing.magic + spacing.varRefs;
  const proportionDenom = spacing.onScaleLiterals + spacing.magic + spacing.varRefs;
  const proportionAdherencePct = proportionDenom ? +(((spacing.onScaleLiterals + spacing.varRefs) / proportionDenom) * 100).toFixed(1) : null;
  const tokenizationRatePct = spaceDenom ? +((spacing.varRefs / spaceDenom) * 100).toFixed(1) : null;
  const typeDenom = typeStat.onScale + typeStat.magic;
  const typeAdherencePct = typeDenom ? +((typeStat.onScale / typeDenom) * 100).toFixed(1) : null;

  const magicHistogram = [...magicMap.entries()]
    .map(([value, e]) => ({ value, count: e.count, categories: e.cats, nearest: nearestStep(value),
      crossToken: (tok.pxTokens.get(value) || []).filter((n) => !/^--space-/.test(n)), samples: e.samples }))
    .sort((a, b) => b.count - a.count || a.value - b.value);

  const report = {
    generatedBy: "govern-visual-harmony/scan-spacing.mjs",
    readOnly: true,
    tokensFile: args.tokens,
    tokensOk: tok.ok,
    spacingScale: tok.scale,
    typeScale: [...tok.typeScale].sort((a, b) => a - b),
    gridModule: module,
    exempt: [...exemptSet].sort((a, b) => a - b),
    scanned: { files: files.length, declarations, pxOccurrences },
    spacing: {
      varRefs: spacing.varRefs,
      onScaleLiterals: spacing.onScaleLiterals,
      magicOccurrences: spacing.magic,
      exemptOccurrences: spacing.exempt,
      distinctMagicValues: magicMap.size,
      proportionAdherencePct, // principle 2 — proportions on the ladder
      tokenizationRatePct, // principle 9 — var() vs literal
      rawTokenizableHint: spacing.onScaleLiterals, // on-scale literals that could be var(--space-*)
    },
    magicHistogram: magicHistogram.slice(0, args.top),
    magicTotalDistinct: magicHistogram.length,
    crossLadderTokens: [...rawTokenizableTokens.entries()].map(([value, r]) => ({ value, count: r.count, tokens: r.tokens })),
    typeScaleCheck: { onScale: typeStat.onScale, magic: typeStat.magic, adherencePct: typeAdherencePct,
      offenders: [...typeStat.offenders.entries()].map(([value, e]) => ({ value, count: e.count, samples: e.samples })).sort((a, b) => b.count - a.count) },
    moduleMultiples: [...moduleMultiples].sort((a, b) => a - b),
    byFile: [...byFile.entries()].map(([file, s]) => ({ file, magic: s.magic, onScaleLiterals: s.onScaleLiterals, varRefs: s.varRefs }))
      .filter((r) => r.magic || r.onScaleLiterals || r.varRefs).sort((a, b) => b.magic - a.magic).slice(0, 40),
  };

  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  writeHumanSummary(report);
  if (args.out) writeOut(args.out, report);
}

function bar(pct) {
  if (pct == null) return "n/a";
  const n = Math.round(pct / 5);
  return "[" + "#".repeat(n) + "-".repeat(20 - n) + "] " + pct + "%";
}
function writeHumanSummary(r) {
  const L = (s) => process.stderr.write(s + "\n");
  L("");
  L("── visual-harmony · spacing census ─────────────────────────────");
  L(`scale ${JSON.stringify(r.spacingScale)}  module ${r.gridModule}px  files ${r.scanned.files}`);
  L(`proportion adherence (P2)  ${bar(r.spacing.proportionAdherencePct)}`);
  L(`tokenization rate  (P9)    ${bar(r.spacing.tokenizationRatePct)}  (var() refs ${r.spacing.varRefs})`);
  L(`type-scale adherence (P8)  ${bar(r.typeScaleCheck.adherencePct)}`);
  L(`on-scale literals ${r.spacing.onScaleLiterals} · magic ${r.spacing.magicOccurrences} occ / ${r.magicTotalDistinct} distinct · exempt ${r.spacing.exemptOccurrences}`);
  L("top magic values (value ×count → nearest step):");
  for (const h of r.magicHistogram.slice(0, 12)) {
    const near = h.nearest ? `${h.nearest.step} ${h.nearest.token || ""}`.trim() : "?";
    const cross = h.crossToken.length ? `  ~${h.crossToken.join("/")}` : "";
    L(`  ${String(h.value).padStart(4)}px ×${String(h.count).padEnd(3)} → ${near}${cross}   e.g. ${h.samples[0] || ""}`);
  }
  L("────────────────────────────────────────────────────────────────");
  L("read-only census. repairs → build-branded-react-app; scale changes → create-app-identity.");
}
function writeOut(dir, r) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "report.json"), JSON.stringify(r, null, 2));
  const md = [];
  md.push(`# Spacing / magic-number census`, "");
  md.push(`- tokens: \`${r.tokensFile}\` (${r.tokensOk ? "ok" : "unreadable"})`);
  md.push(`- scale: \`${JSON.stringify(r.spacingScale)}\`  ·  grid module: \`${r.gridModule}px\``);
  md.push(`- files scanned: ${r.scanned.files}  ·  px occurrences: ${r.scanned.pxOccurrences}`, "");
  md.push(`## Metrics`, "");
  md.push(`| metric | value |`, `| --- | --- |`);
  md.push(`| proportion adherence (P2) | ${r.spacing.proportionAdherencePct ?? "n/a"}% |`);
  md.push(`| tokenization rate (P9) | ${r.spacing.tokenizationRatePct ?? "n/a"}% |`);
  md.push(`| type-scale adherence (P8) | ${r.typeScaleCheck.adherencePct ?? "n/a"}% |`);
  md.push(`| on-scale literals | ${r.spacing.onScaleLiterals} |`);
  md.push(`| magic occurrences / distinct | ${r.spacing.magicOccurrences} / ${r.magicTotalDistinct} |`);
  md.push(`| var() references | ${r.spacing.varRefs} |`, "");
  md.push(`## Top magic values`, "");
  md.push(`| value | count | nearest step | cross-token | sample |`, `| --- | --- | --- | --- | --- |`);
  for (const h of r.magicHistogram) {
    const near = h.nearest ? `${h.nearest.step}px ${h.nearest.token || ""}`.trim() : "?";
    md.push(`| ${h.value}px | ${h.count} | ${near} | ${h.crossToken.join(", ") || "—"} | \`${h.samples[0] || ""}\` |`);
  }
  md.push("", `## Files by magic count`, "");
  md.push(`| file | magic | on-scale lit | var() |`, `| --- | --- | --- | --- |`);
  for (const f of r.byFile) md.push(`| ${f.file} | ${f.magic} | ${f.onScaleLiterals} | ${f.varRefs} |`);
  md.push("", `_Read-only census. Repairs → build-branded-react-app; scale changes → create-app-identity._`);
  fs.writeFileSync(path.join(dir, "summary.md"), md.join("\n") + "\n");
  process.stderr.write(`\nwrote ${path.join(dir, "report.json")} and summary.md\n`);
}

main();
