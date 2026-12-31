import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MainView } from "./main-view";

vi.mock("@/stores/token-store", () => ({
  useTokenStore: vi.fn(),
}));

vi.mock("@/components/features/token-grid", () => ({
  TokenGrid: () => <div>grid</div>,
}));

vi.mock("@/components/features/token-list", () => ({
  TokenList: () => <div>list</div>,
}));

vi.mock("@/components/features/view-toggle", () => ({
  ViewToggle: () => <div>view-toggle</div>,
}));

vi.mock("@/components/features/mode-switcher", () => ({
  ModeSwitcher: () => <div>mode-switcher</div>,
}));

vi.mock("@/components/features/export-dialog", () => ({
  ExportDialog: () => <div>export-dialog</div>,
}));

vi.mock("@/components/features/theme-toggle", () => ({
  ThemeToggle: () => <div>theme-toggle</div>,
}));

vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

const { useTokenStore } = await import("@/stores/token-store");

function mockStore(collectionName: string | null) {
  vi.mocked(useTokenStore).mockImplementation((selector) =>
    selector({
      viewMode: "list",
      activeCollection: collectionName ? { name: collectionName } : null,
      filteredTokenIds: ["t1"],
      searchQuery: "",
    } as never)
  );
}

describe("MainView", () => {
  beforeEach(() => {
    vi.mocked(useTokenStore).mockReset();
  });

  it("Component Token 顶部显示私有 Token 提示", () => {
    mockStore("Component Token");
    render(<MainView />);
    expect(screen.getByRole("alert")).toHaveTextContent("仅 MIUIX 组件私有 Token，请勿调用。");
  });

  it("其他 Collection 不显示 Component Token 提示", () => {
    mockStore("Semantic Token");
    render(<MainView />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
