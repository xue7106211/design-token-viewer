#!/usr/bin/env node
/**
 * Converts Figma W3C DTCG variable exports (figma-token/<Collection>/<Mode>.tokens.json)
 * into the app's Figma-native combined JSON (src/data/sample-tokens-hyperos4.json).
 *
 * Source format (per file = one collection + one mode):
 *   nested groups → leaf token { $type, $value, $extensions }
 *   - color  $value: { components:[r,g,b] (0-1), alpha, hex }
 *   - number $value: number
 *   - alias:  $extensions["com.figma.aliasData"].{targetVariableName, targetVariableSetName}
 *             (references another variable BY NAME within a collection)
 *             Figma sometimes omits aliasData and leaves a DTCG reference string
 *             ("{group.token}"); that form is resolved by path, preferring the
 *             current collection.
 *
 * Output (figma-native):
 *   { collections:[{id,name,modes,variableIds}], variables:{ [id]:{id,name,type,valuesByMode,...} } }
 *
 * Usage: node scripts/figma-dtcg-to-sample.mjs
 */

import { readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { f32 } from "./lib/figma-variables-sync.mjs";
import { ignoredTokenGroupLabel, isIgnoredTokenName } from "./lib/ignored-token-groups.mjs";
import { assertTokenLint } from "./lib/token-lint.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const tokenDir = join(root, "figma-token");
const outPath = join(root, "src", "data", "sample-tokens-hyperos4.json");

// Collection config. modeId is scoped per collection, so reusing light/dark is fine.
const COLLECTIONS = [
  { name: "Component Token", id: "col_component", dir: "Component Token" },
  { name: "Reference Token", id: "col_reference", dir: "Reference Token" },
  { name: "Semantic Token", id: "col_semantic", dir: "Semantic Token" },
];
const MODES = [
  { file: "Light", modeId: "mode_light", name: "Light" },
  { file: "Dark", modeId: "mode_dark", name: "Dark" },
];

/** Recursively walk DTCG tree, yielding [pathArray, tokenObject] for each leaf with $type. */
function walk(obj, path, cb) {
  if (obj && typeof obj === "object" && "$type" in obj) {
    cb(path, obj);
    return;
  }
  if (obj && typeof obj === "object") {
    for (const k of Object.keys(obj)) walk(obj[k], [...path, k], cb);
  }
}

function colorValue(tok) {
  const v = tok.$value;
  const [r, g, b] = v.components;
  // Figma stores channels as float32; sanitize to shortest matching decimal (e.g. 0.6999… → 0.7).
  return {
    type: "COLOR",
    value: {
      r: f32(r),
      g: f32(g),
      b: f32(b),
      a: f32(v.alpha ?? 1),
    },
  };
}

function rawValue(tok) {
  if (tok.$type === "color") return colorValue(tok);
  if (tok.$type === "number") return { type: "NUMBER", value: f32(tok.$value) };
  // Fallback: treat anything else as string
  return { type: "STRING", value: String(tok.$value) };
}

/** DTCG alias string `{group.token}` → slash path. Null when the value is a concrete token. */
function braceAliasPath(value) {
  if (typeof value !== "string" || value.length < 3 || !value.startsWith("{") || !value.endsWith("}")) {
    return null;
  }
  const inner = value.slice(1, -1);
  if (!inner || /[{}]/.test(inner)) return null;
  const path = inner.split(".").filter(Boolean).join("/");
  return path || null;
}

// ---- Pass 1: read every collection/mode, collect token paths + per-mode raw token objects ----
// perColl[collName] = { order: [path...], modes: { modeId: Map<path, tokenObj> } }
const perColl = {};
const ignoredPaths = new Set();
for (const coll of COLLECTIONS) {
  const order = [];
  const seen = new Set();
  const modes = {};
  for (const mode of MODES) {
    const file = join(tokenDir, coll.dir, `${mode.file}.tokens.json`);
    const json = JSON.parse(readFileSync(file, "utf-8"));
    const map = new Map();
    walk(json, [], (p, tok) => {
      const path = p.join("/");
      if (isIgnoredTokenName(path)) {
        ignoredPaths.add(`${coll.name}/${path}`);
        return;
      }
      map.set(path, tok);
      if (!seen.has(path)) {
        seen.add(path);
        order.push(path);
      }
    });
    modes[mode.modeId] = map;
  }
  perColl[coll.name] = { order, modes };
}

// ---- Assign global ids; build name→id lookup keyed by "collectionName\u0000path" ----
const nameToId = new Map();
const idForCollPath = (collName, path) => nameToId.get(`${collName}\u0000${path}`);
let counter = 0;
for (const coll of COLLECTIONS) {
  for (const path of perColl[coll.name].order) {
    nameToId.set(`${coll.name}\u0000${path}`, `var_${counter++}`);
  }
}

function figmaVariableType(token) {
  if (token.$type === "number") return "NUMBER";
  if (token.$type === "color") return "COLOR";
  return "STRING";
}

// ---- Pass 2: build variables with valuesByMode, resolving aliases by name ----
const variables = {};
const collectionsOut = [];
let aliasResolved = 0;
const aliasUnresolved = [];
const archivedReferences = [];

for (const coll of COLLECTIONS) {
  const { order, modes } = perColl[coll.name];
  const variableIds = [];
  for (const path of order) {
    const id = idForCollPath(coll.name, path);
    variableIds.push(id);
    // Pick a representative token for type and extensions, preferring Light.
    const representativeToken =
      modes[MODES[0].modeId].get(path) ?? modes[MODES[1].modeId].get(path);
    const valuesByMode = {};
    for (const mode of MODES) {
      const tok = modes[mode.modeId].get(path);
      if (!tok) continue;
      const alias = tok.$extensions?.["com.figma.aliasData"];
      if (alias && typeof alias.targetVariableName === "string") {
        if (isIgnoredTokenName(alias.targetVariableName)) {
          archivedReferences.push(
            `${coll.name}/${path} [${mode.file}] → ${alias.targetVariableSetName}/${alias.targetVariableName}`,
          );
          continue;
        }
        const targetColl = alias.targetVariableSetName;
        const targetId = idForCollPath(targetColl, alias.targetVariableName);
        if (targetId) {
          valuesByMode[mode.modeId] = { type: "ALIAS", id: targetId };
          aliasResolved++;
          continue;
        }
        aliasUnresolved.push(
          `${coll.name}/${path} [${mode.file}] → ${targetColl}/${alias.targetVariableName}`
        );
        // fall through to raw resolved value
      }
      const bracePath = braceAliasPath(tok.$value);
      if (bracePath && isIgnoredTokenName(bracePath)) {
        archivedReferences.push(`${coll.name}/${path} [${mode.file}] → {${bracePath}}`);
        continue;
      }
      if (bracePath) {
        const targetId =
          idForCollPath(coll.name, bracePath) ??
          COLLECTIONS.map((other) => idForCollPath(other.name, bracePath)).find(Boolean);
        if (targetId) {
          valuesByMode[mode.modeId] = { type: "ALIAS", id: targetId };
          aliasResolved++;
          continue;
        }
        aliasUnresolved.push(
          `${coll.name}/${path} [${mode.file}] → {${bracePath}} (no aliasData)`
        );
        continue;
      }
      valuesByMode[mode.modeId] = rawValue(tok);
    }
    variables[id] = {
      id,
      name: path,
      type: figmaVariableType(representativeToken),
      valuesByMode,
      description: representativeToken.$description,
      scopes: representativeToken.$extensions?.["com.figma.scopes"],
      codeSyntax: {},
    };
  }
  collectionsOut.push({
    id: coll.id,
    name: coll.name,
    modes: MODES.map((m) => ({ modeId: m.modeId, name: m.name })),
    variableIds,
  });
}

const output = { collections: collectionsOut, variables };

// 展示顺序（自上而下）：Component → Semantic → Reference。
// 注意：id 分配仍按 COLLECTIONS 顺序进行，这里只调整输出的 collections 数组顺序，
// 不影响 variables / variableIds，保证 diff 最小且别名解析不变。
const DISPLAY_ORDER = ["col_component", "col_semantic", "col_reference"];
output.collections.sort(
  (a, b) => DISPLAY_ORDER.indexOf(a.id) - DISPLAY_ORDER.indexOf(b.id)
);

if (archivedReferences.length) {
  console.error(`归档分组仍被组外 Token 引用，已停止写入（${archivedReferences.length} 处）`);
  archivedReferences.slice(0, 20).forEach((line) => console.error(`  ${line}`));
  process.exit(1);
}

try {
  assertTokenLint(output);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

writeFileSync(outPath, JSON.stringify(output, null, 2), "utf-8");

const total = Object.keys(variables).length;
console.log(`Wrote ${total} variables across ${collectionsOut.length} collections to ${outPath}`);
collectionsOut.forEach((c) => console.log(`  - ${c.name}: ${c.variableIds.length} tokens`));
console.log(`Aliases resolved: ${aliasResolved}`);
console.log(`Ignored archived groups: ${ignoredPaths.size}（${ignoredTokenGroupLabel()}）`);
console.log(`Aliases unresolved (fell back to raw value): ${aliasUnresolved.length}`);
aliasUnresolved.slice(0, 20).forEach((u) => console.log(`    ! ${u}`));
