import { describe, it, expect } from "vitest";
import { generateCSSBlock, generateCSSThemeBlock, generateCSSToken, getCSSVarName } from "@/lib/code-generators/css";
import type { DesignToken, TokenValue } from "@/types/token";

function makeToken(id: string, name: string, value: TokenValue, aliasOf?: string): DesignToken {
  return {
    id,
    name,
    path: name.split("/"),
    type: value.type,
    collection: "Test",
    group: name.split("/").slice(0, -1).join("/"),
    rawValues: { mode_light: aliasOf ? { type: "ALIAS", id: aliasOf } : (value as never) },
    resolvedValues: { mode_light: value },
    isAlias: Boolean(aliasOf),
    aliasOf,
    referencedBy: [],
  };
}

const grey: TokenValue = { type: "COLOR", value: { r: 14 / 255, g: 16 / 255, b: 18 / 255, a: 1 } };
const ref = makeToken("ref", "solid/grey/miuix_ref_grey_solid_level_1900", grey);
const height = makeToken("h", "height/vertical/miuix_sys_height_vertical_10", { type: "NUMBER", value: 10 });
const sys = makeToken("sys", "bg/miuix_sys_color_bg_primary", grey, "ref");
const tokens = { ref, h: height, sys };

describe("CSS export naming", () => {
  it("uses the leaf name without the group path", () => {
    expect(generateCSSToken(ref, "mode_light")).toBe("--miuix_ref_grey_solid_level_1900: #0e1012;");
    expect(generateCSSToken(height, "mode_light")).toBe("--miuix_sys_height_vertical_10: 10px;");
  });

  it("falls back to the full path when two tokens share a leaf name", () => {
    const a = makeToken("a", "actionsheet/miuix_comp_bg", grey);
    const b = makeToken("b", "dialog/miuix_comp_bg", grey);
    const all = { a, b, ref };
    expect(getCSSVarName(a, all)).toBe("--actionsheet-miuix_comp_bg");
    expect(getCSSVarName(b, all)).toBe("--dialog-miuix_comp_bg");
    expect(getCSSVarName(ref, all)).toBe("--miuix_ref_grey_solid_level_1900");
  });
});

describe("CSS export aliases", () => {
  it("writes an alias as var() to its target", () => {
    expect(generateCSSToken(sys, "mode_light", tokens)).toBe(
      "--miuix_sys_color_bg_primary: var(--miuix_ref_grey_solid_level_1900);"
    );
  });

  it("adds the resolved value as fallback when the target is not in the block", () => {
    expect(generateCSSBlock([ref, sys], "mode_light", ":root", tokens)).toBe(
      ":root {\n  --miuix_ref_grey_solid_level_1900: #0e1012;\n  --miuix_sys_color_bg_primary: var(--miuix_ref_grey_solid_level_1900);\n}"
    );
    expect(generateCSSBlock([sys], "mode_light", ":root", tokens)).toBe(
      ":root {\n  --miuix_sys_color_bg_primary: var(--miuix_ref_grey_solid_level_1900, #0e1012);\n}"
    );
  });
});

describe("CSS theme export", () => {
  const white: TokenValue = { type: "COLOR", value: { r: 1, g: 1, b: 1, a: 1 } };
  const black: TokenValue = { type: "COLOR", value: { r: 0, g: 0, b: 0, a: 1 } };
  const both = (id: string, name: string, light: TokenValue, dark: TokenValue): DesignToken => ({
    ...makeToken(id, name, light),
    rawValues: { mode_light: light as never, mode_dark: dark as never },
    resolvedValues: { mode_light: light, mode_dark: dark },
  });
  const refWhite = both("w", "solid/miuix_ref_white", white, white);
  const refBlack = both("b", "solid/miuix_ref_black", black, black);
  const bg: DesignToken = {
    ...makeToken("bg", "bg/miuix_sys_bg", white, "w"),
    rawValues: { mode_light: { type: "ALIAS", id: "w" }, mode_dark: { type: "ALIAS", id: "b" } },
    resolvedValues: { mode_light: white, mode_dark: black },
  };
  const radius = makeToken("r", "radius/miuix_sys_radius_8", { type: "NUMBER", value: 8 });
  const all = { w: refWhite, b: refBlack, bg, r: radius };

  it("writes Light in :root and only changed lines under prefers-color-scheme: dark", () => {
    expect(generateCSSThemeBlock([refWhite, refBlack, bg, radius], all)).toBe(
      [
        ":root {",
        "  --miuix_ref_white: #ffffff;",
        "  --miuix_ref_black: #000000;",
        "  --miuix_sys_bg: var(--miuix_ref_white);",
        "  --miuix_sys_radius_8: 8px;",
        "}",
        "",
        "@media (prefers-color-scheme: dark) {",
        "  :root {",
        "    --miuix_sys_bg: var(--miuix_ref_black);",
        "  }",
        "}",
      ].join("\n")
    );
  });

  it("omits the dark block when nothing differs", () => {
    expect(generateCSSThemeBlock([radius], all)).toBe(":root {\n  --miuix_sys_radius_8: 8px;\n}");
  });

  it("keeps widget White in :root and Black off the system dark theme", () => {
    const white = { type: "COLOR" as const, value: { r: 1, g: 1, b: 1, a: 1 } };
    const black = { type: "COLOR" as const, value: { r: 0, g: 0, b: 0, a: 1 } };
    const widget = makeToken("widget", "widget/text/miuix_sys_color_widget_text_primary", white);
    widget.rawValues = {
      mode_white: { type: "COLOR", value: white.value },
      mode_black: { type: "COLOR", value: black.value },
    };
    widget.resolvedValues = { mode_white: white, mode_black: black };
    const css = generateCSSThemeBlock([widget]);
    expect(css).toContain(":root {\n  --miuix_sys_color_widget_text_primary: #ffffff;\n}");
    expect(css).toContain('[data-widget-theme="black"] {\n  --miuix_sys_color_widget_text_primary: #000000;\n}');
    expect(css).not.toContain("prefers-color-scheme");
  });
});
