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

import { existsSync, readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { f32 } from "./lib/figma-variables-sync.mjs";
import { ignoredTokenGroupLabel, isIgnoredTokenName } from "./lib/ignored-token-groups.mjs";
import { assertTokenLint } from "./lib/token-lint.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const outPath = join(root, "src", "data", "sample-tokens-hyperos4.json");
const srcFlag = process.argv.indexOf("--src");
const tokenDir = srcFlag >= 0 ? process.argv[srcFlag + 1] : join(root, "figma-token");
if (!tokenDir) {
  console.error("--src 需要目录");
  process.exit(1);
}

// modeId 在 Collection 内唯一。桌面小部件的 White / Black 属于 Semantic，
// Figma 因模式名不同单独导出，这里合并回 Semantic Token。
const LIGHT_DARK = [
  { file: "Light", modeId: "mode_light", name: "Light" },
  { file: "Dark", modeId: "mode_dark", name: "Dark" },
];
const WHITE_BLACK = [
  { file: "White", modeId: "mode_white", name: "White" },
  { file: "Black", modeId: "mode_black", name: "Black" },
];
const COLLECTIONS = [
  { name: "Component Token", id: "col_component", sources: [{ dir: "Component Token", modes: LIGHT_DARK }] },
  { name: "Reference Token", id: "col_reference", sources: [{ dir: "Reference Token", modes: LIGHT_DARK }] },
  {
    name: "Semantic Token",
    id: "col_semantic",
    sources: [
      { dir: "Semantic Token", modes: LIGHT_DARK },
      { dir: "Semantic Token Widget", modes: WHITE_BLACK },
    ],
  },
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
  const modeList = [];
  for (const source of coll.sources) {
    for (const mode of source.modes) {
      modeList.push(mode);
      const file = join(tokenDir, source.dir, `${mode.file}.tokens.json`);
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
  }
  perColl[coll.name] = { order, modes, modeList };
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
  const { order, modes, modeList } = perColl[coll.name];
  const variableIds = [];
  for (const path of order) {
    const id = idForCollPath(coll.name, path);
    variableIds.push(id);
    const representativeToken = modeList.map((mode) => modes[mode.modeId].get(path)).find(Boolean);
    const valuesByMode = {};
    for (const mode of modeList) {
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
    modes: modeList.map((m) => ({ modeId: m.modeId, name: m.name })),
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

const graftedTextStyles = graftTextStyles(output);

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

if (aliasUnresolved.length) {
  console.error(`Aliases unresolved (fell back to raw value): ${aliasUnresolved.length}`);
  aliasUnresolved.slice(0, 20).forEach((u) => console.error(`    ! ${u}`));
  process.exit(1);
}

writeFileSync(outPath, JSON.stringify(output, null, 2), "utf-8");

const total = Object.keys(output.variables).length;
console.log(`Wrote ${total} variables across ${output.collections.length} collections to ${outPath}`);
output.collections.forEach((c) => {
  console.log(`  - ${c.name} [${c.modes.map((m) => m.name).join("/")}]: ${c.variableIds.length} tokens`);
});
console.log(`Text styles kept from previous seed: ${graftedTextStyles}`);
console.log(`Aliases resolved: ${aliasResolved}`);
console.log(`Ignored archived groups: ${ignoredPaths.size}（${ignoredTokenGroupLabel()}）`);
console.log(`Aliases unresolved (fell back to raw value): ${aliasUnresolved.length}`);
aliasUnresolved.slice(0, 20).forEach((u) => console.log(`    ! ${u}`));

/** DTCG 不含 Text Style。把上一份种子里的 text_style/ 接回来，并把字段别名改指新 id。 */
function graftTextStyles(output) {
  if (!existsSync(outPath)) return 0;
  const previous = JSON.parse(readFileSync(outPath, "utf-8"));
  const oldCollectionOf = new Map();
  for (const collection of previous.collections ?? []) {
    for (const id of collection.variableIds ?? []) oldCollectionOf.set(id, collection.name);
  }
  const newIdByKey = new Map();
  for (const collection of output.collections) {
    for (const id of collection.variableIds) {
      newIdByKey.set(`${collection.name}\u0000${output.variables[id].name}`, id);
    }
  }
  const semantic = output.collections.find((collection) => collection.name === "Semantic Token");
  const oldSemantic = previous.collections?.find((collection) => collection.name === "Semantic Token");
  if (!semantic || !oldSemantic) return 0;

  let nextId = 0;
  for (const id of Object.keys(output.variables)) {
    const match = /^var_(\d+)$/.exec(id);
    if (match) nextId = Math.max(nextId, Number(match[1]) + 1);
  }

  const remap = (raw) => {
    if (!raw || typeof raw !== "object") return raw;
    if (raw.type === "ALIAS") {
      const target = previous.variables[raw.id];
      const collectionName = oldCollectionOf.get(raw.id);
      const id = target && collectionName ? newIdByKey.get(`${collectionName}\u0000${target.name}`) : undefined;
      if (!id) {
        throw new Error(`Text Style 别名无法对应：${collectionName ?? "?"}/${target?.name ?? raw.id}`);
      }
      return { type: "ALIAS", id };
    }
    if (raw.type === "TYPOGRAPHY" && raw.value && typeof raw.value === "object") {
      const value = {};
      for (const [field, fieldValue] of Object.entries(raw.value)) value[field] = remap(fieldValue);
      return { type: "TYPOGRAPHY", value };
    }
    return structuredClone(raw);
  };

  let kept = 0;
  for (const id of oldSemantic.variableIds) {
    const variable = previous.variables[id];
    if (!variable || variable.type !== "TYPOGRAPHY" || !variable.name.startsWith("text_style/")) continue;
    if (newIdByKey.has(`Semantic Token\u0000${variable.name}`)) {
      throw new Error(`Text Style 与 DTCG Token 重名：${variable.name}`);
    }
    const newId = `var_${nextId++}`;
    const valuesByMode = {};
    for (const [modeId, raw] of Object.entries(variable.valuesByMode ?? {})) {
      if (modeId === "mode_white" || modeId === "mode_black") continue;
      valuesByMode[modeId] = remap(raw);
    }
    output.variables[newId] = {
      ...structuredClone(variable),
      id: newId,
      valuesByMode,
    };
    semantic.variableIds.push(newId);
    newIdByKey.set(`Semantic Token\u0000${variable.name}`, newId);
    kept++;
  }
  return kept;
}
