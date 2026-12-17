import { describe, expect, it } from "vitest";
import {
  switcherModes,
  systemModeId,
  valueModeId,
  widgetModeCaption,
} from "./mode-display";

const widget = {
  rawValues: {
    mode_white: { type: "COLOR" as const, value: { r: 1, g: 1, b: 1, a: 1 } },
    mode_black: { type: "COLOR" as const, value: { r: 0, g: 0, b: 0, a: 1 } },
  },
};

describe("mode display", () => {
  it("hides White and Black from the mode switcher", () => {
    expect(
      switcherModes([
        { modeId: "mode_light", name: "Light" },
        { modeId: "mode_dark", name: "Dark" },
        { modeId: "mode_white", name: "White" },
        { modeId: "mode_black", name: "Black" },
      ]).map((mode) => mode.name)
    ).toEqual(["Light", "Dark"]);
  });

  it("shows a widget token's White value in Light and Black value in Dark", () => {
    expect(valueModeId(widget, "mode_light")).toBe("mode_white");
    expect(valueModeId(widget, "mode_dark")).toBe("mode_black");
    expect(systemModeId("mode_white")).toBe("mode_light");
    expect(systemModeId("mode_black")).toBe("mode_dark");
  });

  it("keeps a system token on its own mode", () => {
    const token = {
      rawValues: {
        mode_light: { type: "COLOR" as const, value: { r: 1, g: 1, b: 1, a: 1 } },
        mode_dark: { type: "COLOR" as const, value: { r: 0, g: 0, b: 0, a: 1 } },
      },
    };
    expect(valueModeId(token, "mode_light")).toBe("mode_light");
    expect(valueModeId(token, "mode_dark")).toBe("mode_dark");
  });

  it("explains where a widget mode appears", () => {
    expect(widgetModeCaption("mode_white")).toBe("在 Light 视图中显示");
    expect(widgetModeCaption("mode_black")).toBe("在 Dark 视图中显示");
    expect(widgetModeCaption("mode_light")).toBeNull();
  });
});
