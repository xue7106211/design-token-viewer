import type { DesignToken, TokenValue, TypographyValue } from "@/types/token";
import { colorToHex } from "@/lib/contrast";
import { fontStyleToWeight, isItalicFontStyle } from "@/lib/typography";
import { stripCodeSyntaxPrefix } from "./utils";

/**
 * Generate CSS custom property name from a token name or path
 * e.g. "color/blue/500" -> "--color-blue-500"
 */
export function toCSSVarName(name: string): string {
  return `--${name.replace(/\//g, "-").replace(/\s+/g, "-").toLowerCase()}`;
}

function leafName(name: string): string {
  const segments = name.split("/").filter(Boolean);
  return segments[segments.length - 1] ?? name;
}

/**
 * CSS variable name for a token: the leaf segment of its name, without group path.
 * e.g. "solid/grey/miuix_ref_grey_solid_level_1900" -> "--miuix_ref_grey_solid_level_1900".
 * When `tokens` is given and another token shares the same leaf, the full path is used
 * for every token in the clash so no variable silently overrides another.
 */
export function getCSSVarName(token: DesignToken, tokens?: Record<string, DesignToken>): string {
  if (!tokens) return toCSSVarName(stripCodeSyntaxPrefix(leafName(token.name)));
  return getCSSVarNames(tokens).get(token.id) ?? toCSSVarName(stripCodeSyntaxPrefix(leafName(token.name)));
}

// The store replaces the tokens object on every update, so caching by identity stays fresh.
const cssVarNameCache = new WeakMap<Record<string, DesignToken>, Map<string, string>>();

function getCSSVarNames(tokens: Record<string, DesignToken>): Map<string, string> {
  let names = cssVarNameCache.get(tokens);
  if (!names) {
    names = buildCSSVarNames(tokens);
    cssVarNameCache.set(tokens, names);
  }
  return names;
}

function buildCSSVarNames(tokens: Record<string, DesignToken>): Map<string, string> {
  const leafCounts = new Map<string, number>();
  const leafVars = new Map<string, string>();
  for (const token of Object.values(tokens)) {
    const leafVar = toCSSVarName(stripCodeSyntaxPrefix(leafName(token.name)));
    leafVars.set(token.id, leafVar);
    leafCounts.set(leafVar, (leafCounts.get(leafVar) ?? 0) + 1);
  }
  const names = new Map<string, string>();
  for (const token of Object.values(tokens)) {
    const leafVar = leafVars.get(token.id)!;
    names.set(token.id, (leafCounts.get(leafVar) ?? 0) > 1 ? toCSSVarName(stripCodeSyntaxPrefix(token.name)) : leafVar);
  }
  return names;
}

interface CSSTokenContext {
  /** All tokens of the document, used to resolve alias targets and name clashes. */
  tokens?: Record<string, DesignToken>;
  /** Precomputed names for a block export. */
  names?: Map<string, string>;
  /** Ids emitted in the same block. Aliases to tokens outside it get the resolved value as fallback. */
  emittedIds?: Set<string>;
}

/**
 * Format a token value as CSS
 */
function formatCSSValue(value: TokenValue): string {
  switch (value.type) {
    case "COLOR":
      return colorToHex(value.value);
    case "NUMBER":
      return `${value.value}px`;
    case "STRING":
      return `"${value.value}"`;
    case "BOOLEAN":
      return value.value ? "1" : "0";
    case "TYPOGRAPHY":
      return formatCSSFont(value.value);
  }
}

/**
 * TYPOGRAPHY → CSS `font` shorthand, usable as `font: var(--…)`.
 * letterSpacing / paragraphSpacing have no place in the shorthand and are not emitted.
 */
function formatCSSFont(value: TypographyValue): string {
  const italic = isItalicFontStyle(value.fontStyle) ? "italic " : "";
  const weight = fontStyleToWeight(value.fontStyle);
  const lineHeight =
    value.lineHeight === "AUTO" ? "normal" : typeof value.lineHeight === "number" ? `${value.lineHeight}px` : `${value.lineHeight.value}%`;
  return `${italic}${weight} ${value.fontSize}px/${lineHeight} "${value.fontFamily}"`;
}

function nameOf(token: DesignToken, context: CSSTokenContext): string {
  return context.names?.get(token.id) ?? getCSSVarName(token, context.tokens);
}

/**
 * Generate CSS custom property for a single token.
 * With `tokens`, an alias in this mode is written as `var(--target)` instead of its resolved value.
 * Per-field aliases inside TYPOGRAPHY stay literal, because fontStyle maps to a numeric weight.
 */
export function generateCSSToken(
  token: DesignToken,
  modeId?: string,
  tokens?: Record<string, DesignToken>,
  context: Omit<CSSTokenContext, "tokens"> = {}
): string {
  const resolvedModeId = modeId ?? Object.keys(token.resolvedValues)[0];
  const value = token.resolvedValues[resolvedModeId];
  if (!value) return "";

  const ctx: CSSTokenContext = { ...context, tokens };
  const varName = nameOf(token, ctx);
  const raw = token.rawValues[resolvedModeId];
  const target = raw?.type === "ALIAS" ? tokens?.[raw.id] : undefined;
  if (target) {
    const reference = nameOf(target, ctx);
    const outside = ctx.emittedIds && !ctx.emittedIds.has(target.id);
    return outside
      ? `${varName}: var(${reference}, ${formatCSSValue(value)});`
      : `${varName}: var(${reference});`;
  }
  return `${varName}: ${formatCSSValue(value)};`;
}

/**
 * Generate CSS custom properties for multiple tokens
 */
export function generateCSSBlock(
  tokenList: DesignToken[],
  modeId?: string,
  selector: string = ":root",
  tokens?: Record<string, DesignToken>
): string {
  const context: Omit<CSSTokenContext, "tokens"> = tokens
    ? { names: getCSSVarNames(tokens), emittedIds: new Set(tokenList.map((t) => t.id)) }
    : {};
  const lines = tokenList
    .map((t) => generateCSSToken(t, modeId, tokens, context))
    .filter(Boolean)
    .map((line) => `  ${line}`);

  return `${selector} {\n${lines.join("\n")}\n}`;
}

function hasResolvedMode(token: DesignToken, modeId: string): boolean {
  return token.resolvedValues[modeId] != null;
}

/**
 * Light and Dark in one stylesheet for HyperOS H5 pages, which follow the system theme.
 * `:root` holds every token's Light value (or its only mode). The dark media block
 * redeclares only the variables whose Dark line differs; aliases resolve per theme
 * because `var()` is computed on `:root` after the override.
 *
 * White / Black are desktop-widget palettes. White joins `:root` as the default widget
 * value. Black is scoped to `[data-widget-theme="black"]` and does not follow
 * `prefers-color-scheme`.
 */
export function generateCSSThemeBlock(tokenList: DesignToken[], tokens?: Record<string, DesignToken>): string {
  const context: Omit<CSSTokenContext, "tokens"> = tokens
    ? { names: getCSSVarNames(tokens), emittedIds: new Set(tokenList.map((t) => t.id)) }
    : {};
  const light: string[] = [];
  const dark: string[] = [];
  const widgetWhite: string[] = [];
  const widgetBlack: string[] = [];
  for (const token of tokenList) {
    const system = hasResolvedMode(token, "mode_light") || hasResolvedMode(token, "mode_dark");
    if (system) {
      const baseMode = hasResolvedMode(token, "mode_light") ? "mode_light" : "mode_dark";
      const base = generateCSSToken(token, baseMode, tokens, context);
      if (base) light.push(base);
      if (baseMode !== "mode_dark" && hasResolvedMode(token, "mode_dark")) {
        const darkLine = generateCSSToken(token, "mode_dark", tokens, context);
        if (darkLine && darkLine !== base) dark.push(darkLine);
      }
    }
    if (hasResolvedMode(token, "mode_white") || hasResolvedMode(token, "mode_black")) {
      const whiteLine = hasResolvedMode(token, "mode_white")
        ? generateCSSToken(token, "mode_white", tokens, context)
        : "";
      const blackLine = hasResolvedMode(token, "mode_black")
        ? generateCSSToken(token, "mode_black", tokens, context)
        : "";
      if (whiteLine) widgetWhite.push(whiteLine);
      if (blackLine && blackLine !== whiteLine) widgetBlack.push(blackLine);
    }
    if (!system && !hasResolvedMode(token, "mode_white") && !hasResolvedMode(token, "mode_black")) {
      const only = Object.keys(token.resolvedValues)[0];
      if (!only) continue;
      const line = generateCSSToken(token, only, tokens, context);
      if (line) light.push(line);
    }
  }

  const root = `:root {\n${[...light, ...widgetWhite].map((line) => `  ${line}`).join("\n")}\n}`;
  const parts = [root];
  if (dark.length > 0) {
    parts.push(
      `@media (prefers-color-scheme: dark) {\n  :root {\n${dark.map((line) => `    ${line}`).join("\n")}\n  }\n}`
    );
  }
  if (widgetBlack.length > 0) {
    parts.push(`[data-widget-theme="black"] {\n${widgetBlack.map((line) => `  ${line}`).join("\n")}\n}`);
  }
  return parts.join("\n\n");
}
