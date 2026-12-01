/**
 * 归档分组。后续 Token 更新（DTCG 转换、Figma MCP 同步、GitLab CSV）都跳过这些 Token，
 * 不写入种子、协作文档、数据库或 CSV。
 *
 * Figma 基线 figma-token/figma-variables.json 仍保留它们，这样增量校验和能与 Figma 对齐。
 * 组外 Token 或 Text Style 若仍引用归档分组，同步中止。
 */
import { canonicalChecksum } from "./figma-variables-sync.mjs";

export const IGNORED_TOKEN_GROUPS = Object.freeze([
  Object.freeze({
    name: "miuix_legacy",
    since: "2026-11-30",
    reason: "老 MIUIX 颜色 Token，处于维护和归档状态",
  }),
]);

export function isIgnoredTokenName(name) {
  const group = String(name ?? "").split("/")[0];
  return IGNORED_TOKEN_GROUPS.some((item) => item.name === group);
}

export function ignoredTokenGroupLabel() {
  return IGNORED_TOKEN_GROUPS.map((item) => `${item.name}/（${item.reason}，自 ${item.since}）`).join("；");
}

function aliasTarget(value) {
  return Array.isArray(value) && value[0] === "@" ? value : null;
}

/**
 * 从规范快照中去掉归档分组，并重算发布用校验和。
 * 返回的快照只用于写入种子、文档和 CSV，不能当作 Figma 基线。
 */
export function omitIgnoredTokenGroups(snapshot) {
  const omitted = [];
  const collections = (snapshot.collections ?? []).map((collection) => ({
    ...collection,
    variables: collection.variables.filter((entry) => {
      if (!isIgnoredTokenName(entry[0])) return true;
      omitted.push(`${collection.name}/${entry[0]}`);
      return false;
    }),
  }));

  const dangling = [];
  const visit = (owner, value) => {
    const alias = aliasTarget(value);
    if (alias && isIgnoredTokenName(alias[2])) dangling.push(`${owner} → ${alias[1]}/${alias[2]}`);
  };
  for (const collection of collections) {
    for (const [name, , values] of collection.variables) {
      for (const value of values ?? []) visit(`${collection.name}/${name}`, value);
    }
  }
  for (const [name, , fields] of snapshot.textStyles ?? []) {
    for (const [, value] of fields ?? []) visit(`text_style/${name}`, value);
  }
  if (dangling.length) {
    throw new Error(
      `归档分组仍被引用，已停止写入（${dangling.length} 处）：\n  ${dangling.slice(0, 20).join("\n  ")}`,
    );
  }

  return {
    snapshot: {
      ...snapshot,
      collections,
      checksum: canonicalChecksum(collections, snapshot.textStyles),
    },
    omitted,
  };
}
