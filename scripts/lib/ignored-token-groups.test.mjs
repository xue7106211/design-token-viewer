// @vitest-environment node
import { describe, expect, it } from "vitest";
import { isIgnoredTokenName, omitIgnoredTokenGroups } from "./ignored-token-groups.mjs";

function snapshot(variables, textStyles = []) {
  return {
    format: "figma-variables@1",
    exportedAt: null,
    checksum: "original",
    collections: [{ name: "Component Token", modes: ["Light", "Dark"], variables }],
    textStyles,
  };
}

const kept = ["button/miuix_comp_button_color_fill_enabled", "COLOR", [[1, 1, 1, 1], [0, 0, 0, 1]], [], "", {}];
const archived = ["miuix_legacy/button/miuix_comp_button_color_fill_enabled", "COLOR", [[1, 0, 0, 1], [1, 0, 0, 1]], [], "", {}];
const moved = ["cloud_sync/miuix_comp_cloud_sync_color_text_enabled_legacy", "COLOR", [[0, 0, 0, 1], [1, 1, 1, 1]], [], "", {}];

describe("ignored token groups", () => {
  it("只忽略 miuix_legacy/ 分组，名字里带 legacy 的现行 Token 保留", () => {
    expect(isIgnoredTokenName(archived[0])).toBe(true);
    expect(isIgnoredTokenName("miuix_legacy")).toBe(true);
    expect(isIgnoredTokenName(kept[0])).toBe(false);
    expect(isIgnoredTokenName(moved[0])).toBe(false);
  });

  it("发布快照去掉归档分组并换掉校验和", () => {
    const source = snapshot([kept, archived, moved]);
    const { snapshot: publish, omitted } = omitIgnoredTokenGroups(source);
    expect(omitted).toEqual([`Component Token/${archived[0]}`]);
    expect(publish.collections[0].variables.map((entry) => entry[0])).toEqual([kept[0], moved[0]]);
    expect(publish.checksum).not.toBe(source.checksum);
    expect(source.collections[0].variables).toHaveLength(3);
  });

  it("组外 Token 或 Text Style 仍引用归档分组时中止", () => {
    const alias = ["stroke/miuix_sys_color_stroke_enabled", "COLOR", [
      ["@", "Component Token", archived[0]],
      [0, 0, 0, 1],
    ], [], "", {}];
    expect(() => omitIgnoredTokenGroups(snapshot([alias, archived]))).toThrow(/已停止写入/);
    expect(() => omitIgnoredTokenGroups(snapshot([kept], [
      ["body", "", [["fontSize", ["@", "Component Token", archived[0]]]]],
    ]))).toThrow(/text_style\/body/);
  });
});
