import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignToken, RawTokenValue, TokenType, TokenValue } from "@/types/token";
import { TokenInspector } from "./token-inspector";

vi.mock("@/stores/token-store", () => ({
  useTokenStore: vi.fn(),
}));

vi.mock("@/lib/token-resolver", () => ({
  getAliasChain: vi.fn(() => []),
}));

vi.mock("@/lib/code-generators", () => ({
  generateTokenCode: vi.fn(() => "generated code"),
}));

vi.mock("@/lib/contrast", () => ({
  colorToHex: vi.fn(() => "#000000"),
  colorToHexWithAlpha: vi.fn(() => "#00000099"),
  colorToRGB: vi.fn(() => "rgba(0, 0, 0, 0.60)"),
  colorToHSL: vi.fn(() => "hsla(0, 0%, 0%, 0.60)"),
  contrastRatio: vi.fn(() => 4.5),
  getWCAGLevel: vi.fn(() => "AA"),
}));

vi.mock("./color-swatch", () => ({
  ColorSwatch: () => <div data-testid="color-swatch" />,
}));

vi.mock("./number-preview", () => ({
  NumberPreview: () => <div data-testid="number-preview" />,
}));

vi.mock("./code-output", () => ({
  CodeOutput: () => <div data-testid="code-output" />,
}));

vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/ui/separator", () => ({
  Separator: () => <hr />,
}));

const { useTokenStore } = await import("@/stores/token-store");

const valuesByType: Record<TokenType, TokenValue> = {
  COLOR: { type: "COLOR", value: { r: 0, g: 0, b: 0, a: 0.6 } },
  NUMBER: { type: "NUMBER", value: 16 },
  STRING: { type: "STRING", value: "value" },
  BOOLEAN: { type: "BOOLEAN", value: true },
  TYPOGRAPHY: {
    type: "TYPOGRAPHY",
    value: { fontFamily: "MiSans", fontStyle: "Medium", fontSize: 32, lineHeight: 42 },
  },
};

const fontSizeToken: DesignToken = {
  id: "ref-size",
  name: "number/font_size/miuix_ref_font_size_32",
  path: ["number", "font_size", "miuix_ref_font_size_32"],
  type: "NUMBER",
  collection: "Reference Token",
  group: "number/font_size",
  rawValues: { light: { type: "NUMBER", value: 32 } },
  resolvedValues: { light: { type: "NUMBER", value: 32 } },
  isAlias: false,
  referencedBy: ["token-1"],
};

function toRaw(type: TokenType, value: TokenValue): RawTokenValue {
  if (value.type !== "TYPOGRAPHY") return value;
  return {
    type: "TYPOGRAPHY",
    value: {
      fontFamily: { type: "STRING", value: value.value.fontFamily },
      fontStyle: { type: "STRING", value: value.value.fontStyle },
      fontSize: { type: "ALIAS", id: fontSizeToken.id },
      lineHeight:
        value.value.lineHeight === "AUTO"
          ? { type: "AUTO" }
          : typeof value.value.lineHeight === "number"
            ? { type: "NUMBER", value: value.value.lineHeight }
            : { type: "PERCENT", value: value.value.lineHeight.value },
    },
  };
}

function makeToken(type: TokenType = "COLOR", scopes?: string[]): DesignToken {
  const value = valuesByType[type];

  return {
    id: "token-1",
    name: "text/default/miuix_color_text_primary_pressed",
    path: ["text", "default", "miuix_color_text_primary_pressed"],
    type,
    collection: "Semantic Token",
    group: "text/default",
    rawValues: { light: toRaw(type, value) },
    resolvedValues: { light: value },
    isAlias: false,
    referencedBy: [],
    description: "用于主要文字的按下状态，反馈正在进行的按压操作。",
    scopes,
  };
}

function setupStore(
  token: DesignToken,
  options?: {
    activeModeId?: string;
    activeCollection?: {
      id: string;
      name: string;
      modes: { modeId: string; name: string }[];
      tokenIds: string[];
    } | null;
  }
) {
  const state = {
    selectedTokenId: token.id,
    tokens: { [token.id]: token, [fontSizeToken.id]: fontSizeToken },
    activeCollection: options?.activeCollection ?? null,
    activeModeId: options?.activeModeId ?? "light",
    selectToken: vi.fn(),
    inspectorOpen: true,
    setInspectorOpen: vi.fn(),
    codeFormat: "android" as const,
    inspectorWidth: 320,
    setInspectorWidth: vi.fn(),
  };

  (useTokenStore as unknown as ReturnType<typeof vi.fn>).mockImplementation(
    (selector: (store: typeof state) => unknown) => selector(state)
  );
}

function expectBefore(first: HTMLElement, second: HTMLElement) {
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
}

const tokenTypes = ["COLOR", "NUMBER", "STRING", "BOOLEAN", "TYPOGRAPHY"] as const;
const missingScopeCases = [
  { label: "undefined", scopes: undefined },
  { label: "empty array", scopes: [] },
  { label: "blank values", scopes: ["", "   "] },
];

describe("TokenInspector Token Scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows scopes in source order between description and contrast", () => {
    setupStore(makeToken("COLOR", ["TEXT_FILL", "STROKE_COLOR"]));

    render(<TokenInspector />);

    const descriptionHeading = screen.getByText("描述");
    const scopeHeading = screen.getByText("Token Scope");
    const firstScope = screen.getByText("TEXT_FILL");
    const secondScope = screen.getByText("STROKE_COLOR");
    const contrastHeading = screen.getByText("对比度");

    expectBefore(descriptionHeading, scopeHeading);
    expectBefore(scopeHeading, contrastHeading);
    expectBefore(firstScope, secondScope);
  });

  it.each(tokenTypes)("shows Token Scope for %s tokens", (type) => {
    setupStore(makeToken(type, ["ALL_SCOPES"]));

    render(<TokenInspector />);

    expect(screen.getByText("Token Scope")).toBeInTheDocument();
    expect(screen.getByText("ALL_SCOPES")).toBeInTheDocument();
  });

  it.each(missingScopeCases)("shows a fallback for $label", ({ scopes }) => {
    setupStore(makeToken("COLOR", scopes));

    render(<TokenInspector />);

    expect(screen.getByText("Token Scope")).toBeInTheDocument();
    expect(screen.getByText("未设置")).toBeInTheDocument();
  });
});

describe("TokenInspector TYPOGRAPHY", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows size/line-height, family/style and per-field references", () => {
    setupStore(makeToken("TYPOGRAPHY"));

    render(<TokenInspector />);

    expect(screen.getByText("32/42")).toBeInTheDocument();
    expect(screen.getByText("MiSans · Medium")).toBeInTheDocument();
    expect(screen.getByText("Font size")).toBeInTheDocument();
    expect(screen.getByText(fontSizeToken.name)).toBeInTheDocument();
    expect(screen.getByText("42px")).toBeInTheDocument();
  });

  it("shows Auto for an AUTO line height and does not show a pixel line height", () => {
    const token = makeToken("TYPOGRAPHY");
    token.resolvedValues.light = {
      type: "TYPOGRAPHY",
      value: { fontFamily: "MiSans", fontStyle: "Medium", fontSize: 32, lineHeight: "AUTO" },
    };
    token.rawValues.light = {
      type: "TYPOGRAPHY",
      value: {
        fontFamily: { type: "STRING", value: "MiSans" },
        fontStyle: { type: "STRING", value: "Medium" },
        fontSize: { type: "NUMBER", value: 32 },
        lineHeight: { type: "AUTO" },
      },
    };
    setupStore(token);

    render(<TokenInspector />);

    expect(screen.getByText("32/Auto")).toBeInTheDocument();
    expect(screen.getByText("Auto")).toBeInTheDocument();
    expect(screen.queryByText("42px")).not.toBeInTheDocument();
  });
});

describe("TokenInspector widget modes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows White and Black values inside Light and labels both modes", () => {
    const token = makeToken("COLOR");
    token.rawValues = {
      mode_white: { type: "COLOR", value: { r: 1, g: 1, b: 1, a: 1 } },
      mode_black: { type: "COLOR", value: { r: 0, g: 0, b: 0, a: 1 } },
    };
    token.resolvedValues = {
      mode_white: { type: "COLOR", value: { r: 1, g: 1, b: 1, a: 1 } },
      mode_black: { type: "COLOR", value: { r: 0, g: 0, b: 0, a: 1 } },
    };
    setupStore(token, {
      activeModeId: "mode_light",
      activeCollection: {
        id: "col_semantic",
        name: "Semantic Token",
        modes: [
          { modeId: "mode_light", name: "Light" },
          { modeId: "mode_dark", name: "Dark" },
          { modeId: "mode_white", name: "White" },
          { modeId: "mode_black", name: "Black" },
        ],
        tokenIds: [token.id],
      },
    });

    render(<TokenInspector />);

    expect(screen.getByText(/桌面小部件 Token/)).toBeInTheDocument();
    expect(screen.getAllByText("White").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Black").length).toBeGreaterThan(0);
    expect(screen.getByText("在 Light 视图中显示")).toBeInTheDocument();
    expect(screen.getByText("在 Dark 视图中显示")).toBeInTheDocument();
    expect(screen.queryByText("Light")).not.toBeInTheDocument();
  });
});
