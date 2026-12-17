import type { DesignToken } from "@/types/token";

const WIDGET_VALUE_FOR_SYSTEM: Record<string, string> = {
  mode_light: "mode_white",
  mode_dark: "mode_black",
};

/** White and Black stay in the data, and are shown through Light and Dark. */
export function isWidgetPaletteMode(modeId: string) {
  return modeId === "mode_white" || modeId === "mode_black";
}

export function switcherModes<T extends { modeId: string }>(modes: T[]): T[] {
  const systemModes = modes.filter((mode) => !isWidgetPaletteMode(mode.modeId));
  return systemModes.length > 0 ? systemModes : modes;
}

/** A saved White or Black selection is the Light or Dark view that displays it. */
export function systemModeId(modeId: string | null | undefined): string | null {
  if (!modeId) return null;
  if (modeId === "mode_white") return "mode_light";
  if (modeId === "mode_black") return "mode_dark";
  return modeId;
}

export function valueModeId(
  token: Pick<DesignToken, "rawValues">,
  activeModeId: string | null | undefined
): string | undefined {
  const requested = systemModeId(activeModeId);
  if (!requested) return Object.keys(token.rawValues)[0];
  if (Object.prototype.hasOwnProperty.call(token.rawValues, requested)) return requested;
  const paired = WIDGET_VALUE_FOR_SYSTEM[requested];
  if (paired && Object.prototype.hasOwnProperty.call(token.rawValues, paired)) return paired;
  return undefined;
}

export function usesWidgetPalette(token: Pick<DesignToken, "rawValues">) {
  return Object.keys(token.rawValues).some(isWidgetPaletteMode);
}

export function widgetModeCaption(modeId: string): string | null {
  if (modeId === "mode_white") return "在 Light 视图中显示";
  if (modeId === "mode_black") return "在 Dark 视图中显示";
  return null;
}
