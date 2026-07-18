#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SCHEMA = path.resolve(HERE, "../schema/identity.schema.json");

function resolvePointer(root, ref) {
  if (!ref.startsWith("#/")) throw new Error(`Unsupported schema reference: ${ref}`);
  return ref.slice(2).split("/").reduce((value, segment) => {
    const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
    return value?.[key];
  }, root);
}

function jsonType(value) {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value;
}

function schemaErrors(value, schema, rootSchema, pointer = "$") {
  if (schema.$ref) return schemaErrors(value, resolvePointer(rootSchema, schema.$ref), rootSchema, pointer);
  const errors = [];
  const push = (code, message) => errors.push({ phase: "structure", code, path: pointer, message });

  if (Object.hasOwn(schema, "const") && value !== schema.const) {
    push("const", `must equal ${JSON.stringify(schema.const)}`);
    return errors;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    push("enum", `must be one of ${schema.enum.join(", ")}`);
    return errors;
  }
  if (schema.type && jsonType(value) !== schema.type) {
    push("type", `must be ${schema.type}; received ${jsonType(value)}`);
    return errors;
  }

  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) push("minLength", "must not be empty");
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) push("pattern", `does not match ${schema.pattern}`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) push("minimum", `must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) push("maximum", `must be <= ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) push("minItems", `must contain at least ${schema.minItems} items`);
    if (schema.uniqueItems) {
      const serialized = value.map((item) => JSON.stringify(item));
      if (new Set(serialized).size !== serialized.length) push("uniqueItems", "must not contain duplicate items");
    }
    if (schema.items) value.forEach((item, index) => errors.push(...schemaErrors(item, schema.items, rootSchema, `${pointer}[${index}]`)));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    if (schema.minProperties !== undefined && Object.keys(value).length < schema.minProperties) push("minProperties", `must contain at least ${schema.minProperties} properties`);
    for (const required of schema.required ?? []) {
      if (!Object.hasOwn(value, required)) errors.push({ phase: "structure", code: "required", path: `${pointer}.${required}`, message: "is required" });
    }
    for (const [key, child] of Object.entries(value)) {
      if (schema.properties?.[key]) errors.push(...schemaErrors(child, schema.properties[key], rootSchema, `${pointer}.${key}`));
      else if (schema.additionalProperties === false) errors.push({ phase: "structure", code: "additionalProperties", path: `${pointer}.${key}`, message: "is not allowed" });
      else if (schema.additionalProperties && typeof schema.additionalProperties === "object") errors.push(...schemaErrors(child, schema.additionalProperties, rootSchema, `${pointer}.${key}`));
    }
  }
  return errors;
}

function duplicateIds(items) {
  const seen = new Set();
  const duplicates = new Set();
  for (const item of items) {
    if (seen.has(item.id)) duplicates.add(item.id);
    seen.add(item.id);
  }
  return [...duplicates];
}

export function validateSemantics(document, requestedMode) {
  const errors = [];
  const add = (code, pathName, message) => errors.push({ phase: "semantics", code, path: pathName, message });
  const mode = document.identity.mode;

  if (requestedMode && mode !== requestedMode) add("mode-mismatch", "$.identity.mode", `manifest mode ${mode} does not match requested mode ${requestedMode}`);

  const evidenceIds = new Set(document.evidence.map(({ id }) => id));
  for (const id of duplicateIds(document.evidence)) add("duplicate-id", "$.evidence", `duplicate evidence id ${id}`);
  for (const id of duplicateIds(document.decisions)) add("duplicate-id", "$.decisions", `duplicate decision id ${id}`);
  for (const id of duplicateIds(document.territories)) add("duplicate-id", "$.territories", `duplicate territory id ${id}`);

  document.decisions.forEach((decision, decisionIndex) => {
    decision.evidence_ids.forEach((id) => {
      if (!evidenceIds.has(id)) add("unknown-evidence", `$.decisions[${decisionIndex}].evidence_ids`, `references missing evidence ${id}`);
    });
  });

  const selected = document.territories.filter(({ status }) => status === "selected");
  if (selected.length !== 1) add("territory-selection", "$.territories", `exactly one territory must be selected; found ${selected.length}`);
  if (!selected.some(({ id }) => id === document.direction.selected_territory_id)) {
    add("direction-selection", "$.direction.selected_territory_id", "must reference the selected territory");
  }

  const sourceTypes = new Set(document.evidence.map(({ type }) => type));
  if (mode === "genesis") {
    if (!sourceTypes.has("brief")) add("genesis-brief", "$.evidence", "genesis requires a brief source");
    if (document.territories.length < 3) add("genesis-territories", "$.territories", "genesis requires at least three contrasting creative territories");
  }
  if (mode === "evolution") {
    if (!sourceTypes.has("existing_identity")) add("evolution-baseline", "$.evidence", "evolution requires an existing_identity source");
    if (!sourceTypes.has("audit")) add("evolution-audit", "$.evidence", "evolution requires an audit source");
  }
  if (mode === "reconstruction") {
    if (!sourceTypes.has("code")) add("reconstruction-code", "$.evidence", "reconstruction requires code evidence");
    if (!sourceTypes.has("runtime")) add("reconstruction-runtime", "$.evidence", "reconstruction requires runtime evidence");
  }

  const colorNames = document.foundations.color.tokens.map(({ name }) => name);
  if (new Set(colorNames).size !== colorNames.length) add("duplicate-color-token", "$.foundations.color.tokens", "color token names must be unique");
  const colorRoles = new Set(document.foundations.color.tokens.map(({ role }) => role));
  for (const role of ["structural", "semantic", "accent", "data"]) {
    if (!colorRoles.has(role)) add("missing-color-role", "$.foundations.color.tokens", `missing ${role} color role`);
  }
  if (!document.systems.motion.reduced_motion) add("reduced-motion", "$.systems.motion.reduced_motion", "a reduced-motion path is mandatory");

  const expectedVersion = document.identity.version;
  const expectedHash = document.identity.manifest_hash;
  for (const [index, artifact] of document.governance.generated_file_policy.mirrors.entries()) {
    if (artifact.identity_version !== expectedVersion) {
      add("document-parity", `$.governance.generated_file_policy.mirrors[${index}].identity_version`, `document ${artifact.id} is at ${artifact.identity_version}, expected ${expectedVersion}`);
    }
    if (artifact.manifest_hash !== expectedHash) add("document-parity", `$.governance.generated_file_policy.mirrors[${index}].manifest_hash`, `document ${artifact.id} has a stale manifest hash`);
    if (!["current", "verified"].includes(artifact.status)) {
      add("document-parity", `$.governance.generated_file_policy.mirrors[${index}].status`, `document ${artifact.id} is ${artifact.status}, expected current or verified`);
    }
  }
  for (const [index, artifact] of document.outputs.entries()) {
    if (artifact.identity_version !== expectedVersion) add("output-parity", `$.outputs[${index}].identity_version`, `output ${artifact.id} is at ${artifact.identity_version}, expected ${expectedVersion}`);
    if (artifact.manifest_hash !== expectedHash) add("output-parity", `$.outputs[${index}].manifest_hash`, `output ${artifact.id} has a stale manifest hash`);
  }

  const checkTypes = new Set(document.verification.required_checks.map(({ type }) => type));
  for (const type of ["schema", "accessibility", "visual"]) {
    if (!checkTypes.has(type)) add("missing-check", "$.verification.required_checks", `missing ${type} verification`);
  }
  if (mode === "reconstruction" && !checkTypes.has("drift")) add("missing-check", "$.verification.required_checks", "reconstruction requires drift verification");

  if (document.identity.status === "frozen") {
    for (const gate of ["brief", "territory", "freeze"]) {
      if (!document.decisions.some((decision) => decision.gate === gate && decision.status === "approved")) add("missing-approval-gate", "$.decisions", `frozen identity requires an approved ${gate} gate`);
    }
    document.verification.required_checks.forEach((check, index) => {
      if (!["passed", "waived"].includes(check.status)) add("verification-incomplete", `$.verification.required_checks[${index}].status`, `frozen identity has ${check.status} check ${check.id}`);
    });
  }
  return errors;
}

export async function validateIdentity(filePath, options = {}) {
  const schemaPath = options.schemaPath ?? DEFAULT_SCHEMA;
  const [source, schemaSource] = await Promise.all([readFile(filePath, "utf8"), readFile(schemaPath, "utf8")]);
  let document;
  let schema;
  try {
    document = JSON.parse(source);
  } catch (error) {
    return { valid: false, mode: null, errors: [{ phase: "parse", code: "invalid-json", path: "$", message: error.message }] };
  }
  try {
    schema = JSON.parse(schemaSource);
  } catch (error) {
    throw new Error(`Invalid validator schema at ${schemaPath}: ${error.message}`);
  }
  const structural = schemaErrors(document, schema, schema);
  const semantic = structural.length === 0 ? validateSemantics(document, options.mode) : [];
  const errors = [...structural, ...semantic];
  return { valid: errors.length === 0, mode: document.identity?.mode ?? null, version: document.identity?.version ?? null, errors };
}

function usage() {
  return "Usage: node validate-identity.mjs <identity.json> [--mode genesis|evolution|reconstruction] [--schema path] [--json]";
}

function parseArgs(argv) {
  const options = { json: false };
  let filePath;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") options.json = true;
    else if (arg === "--mode") options.mode = argv[++index];
    else if (arg === "--schema") options.schemaPath = path.resolve(argv[++index]);
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg.startsWith("-")) throw new Error(`Unknown option: ${arg}`);
    else if (!filePath) filePath = path.resolve(arg);
    else throw new Error(`Unexpected argument: ${arg}`);
  }
  if (options.mode && !["genesis", "evolution", "reconstruction"].includes(options.mode)) throw new Error(`Invalid mode: ${options.mode}`);
  return { filePath, options };
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error(usage());
    process.exitCode = 2;
    return;
  }
  if (parsed.options.help) {
    console.log(usage());
    return;
  }
  if (!parsed.filePath) {
    console.error(usage());
    process.exitCode = 2;
    return;
  }
  try {
    const result = await validateIdentity(parsed.filePath, parsed.options);
    if (parsed.options.json) console.log(JSON.stringify(result, null, 2));
    else if (result.valid) console.log(`VALID ${parsed.filePath} (${result.mode}, version ${result.version})`);
    else {
      console.error(`INVALID ${parsed.filePath}`);
      result.errors.forEach((error) => console.error(`- [${error.phase}/${error.code}] ${error.path}: ${error.message}`));
    }
    if (!result.valid) process.exitCode = 1;
  } catch (error) {
    console.error(`ERROR ${error.message}`);
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
