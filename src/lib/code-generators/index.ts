import type { DesignToken, CodeFormat } from "@/types/token";
import { generateCSSToken, generateCSSThemeBlock } from "./css";
import { generateAndroidToken, generateAndroidExportBlock } from "./android";

export { generateCSSToken, generateCSSBlock, generateCSSThemeBlock } from "./css";
export { generateAndroidToken, generateAndroidBlock, generateAndroidExportBlock } from "./android";

/**
 * Generate code for a single token in the specified format
 */
export function generateTokenCode(
  token: DesignToken,
  format: CodeFormat,
  modeId?: string,
  tokens?: Record<string, DesignToken>
): string {
  switch (format) {
    case "css":
      return generateCSSToken(token, modeId, tokens);
    case "android":
      return generateAndroidToken(token, modeId, tokens);
  }
}

/**
 * Pull the identifier out of a single-token snippet, for compact display:
 * Android `<color name="x">…` → `x`; CSS `--x: …;` → `--x`.
 * Falls back to the whole snippet when no identifier is found.
 */
export function getTokenCodeIdentifier(code: string, format: CodeFormat): string {
  const match = format === "android" ? code.match(/\bname="([^"]+)"/) : code.match(/^\s*(--[^:\s]+)\s*:/);
  return match?.[1] ?? code;
}

/**
 * Generate code block for multiple tokens.
 * Android and CSS exports both write Light and Dark into one file. `modeId` is unused for these blocks.
 */
export function generateTokenBlock(
  tokenList: DesignToken[],
  format: CodeFormat,
  modeId?: string,
  tokens?: Record<string, DesignToken>
): string {
  switch (format) {
    case "css":
      return generateCSSThemeBlock(tokenList, tokens);
    case "android":
      return generateAndroidExportBlock(tokenList, tokens);
  }
}
