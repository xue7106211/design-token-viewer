import { describe, expect, it, vi } from "vitest";
import type { DesignToken, TokenCollection } from "@/types/token";
import { useChangeLogStore } from "./changelog-store";
import {
  getDefaultCollectionId,
  getHydratedCollectionId,
  sortCollectionsForDocument,
  useTokenStore,
} from "./token-store";

vi.mock("@/lib/collaboration/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/collaboration/client")>(
    "@/lib/collaboration/client"
  );
  return {
    ...actual,
    apiRequest: vi.fn().mockResolvedValue({}),
  };
});

function makeCollection(id: string, name: string): TokenCollection {
  return {
    id,
    name,
    modes: [{ modeId: "light", name: "Light" }],
    tokenIds: [],
  };
}

describe("token-store collection defaults", () => {
  it("sorts HyperOS 5 collections as Component, Semantic, Reference", () => {
    const collections = [
      makeCollection("col_reference", "Reference Token"),
      makeCollection("col_component", "Component Token"),
      makeCollection("col_semantic", "Semantic Token"),
    ];

    expect(sortCollectionsForDocument(collections, "hyperos4").map((collection) => collection.name)).toEqual([
      "Component Token",
      "Semantic Token",
      "Reference Token",
    ]);
  });

  it("defaults HyperOS 5 to Semantic Token", () => {
    expect(getDefaultCollectionId("hyperos4")).toBe("col_semantic");
  });

  it("keeps a persisted Reference Token selection", () => {
    expect(getHydratedCollectionId("hyperos4", "col_reference")).toBe("col_reference");
  });

  it("falls back to the document default when nothing is persisted", () => {
    expect(getHydratedCollectionId("hyperos4", undefined)).toBe("col_semantic");
  });

  it("clears the changelog cache when the active document changes", () => {
    useTokenStore.setState({ activeDocumentId: "hyperos4" });
    useChangeLogStore.setState({
      entries: [
        {
          id: "log-1",
          timestamp: 1,
          ip: "127.0.0.1",
          changeType: "update_value",
        },
      ],
      total: 1,
      epoch: 2,
    });

    useTokenStore.getState().setActiveDocument("hyperos3");

    expect(useChangeLogStore.getState().entries).toEqual([]);
    expect(useChangeLogStore.getState().total).toBe(0);
    expect(useChangeLogStore.getState().epoch).toBe(3);
  });

  it("shows widget tokens inside Light and keeps White on the Light view", () => {
    const light: DesignToken = {
      id: "light",
      name: "text/miuix_sys_color_text_primary",
      path: ["text", "miuix_sys_color_text_primary"],
      type: "COLOR",
      collection: "Semantic Token",
      group: "text",
      rawValues: { mode_light: { type: "COLOR", value: { r: 0, g: 0, b: 0, a: 1 } } },
      resolvedValues: {},
      isAlias: false,
      referencedBy: [],
    };
    const widget: DesignToken = {
      id: "widget",
      name: "widget/text/miuix_sys_color_widget_text_primary",
      path: ["widget", "text", "miuix_sys_color_widget_text_primary"],
      type: "COLOR",
      collection: "Semantic Token",
      group: "widget/text",
      rawValues: { mode_white: { type: "COLOR", value: { r: 1, g: 1, b: 1, a: 1 } } },
      resolvedValues: {},
      isAlias: false,
      referencedBy: [],
    };
    const collection: TokenCollection = {
      id: "col_semantic",
      name: "Semantic Token",
      modes: [
        { modeId: "mode_light", name: "Light" },
        { modeId: "mode_white", name: "White" },
      ],
      tokenIds: ["light", "widget"],
    };
    useTokenStore.setState({
      activeDocumentId: "hyperos4",
      tokens: { light, widget },
      collections: [collection],
      activeCollection: collection,
      activeCollectionId: collection.id,
      searchQuery: "",
    });

    useTokenStore.getState().setActiveMode("mode_light");
    expect(useTokenStore.getState().activeModeId).toBe("mode_light");
    expect(useTokenStore.getState().filteredTokenIds).toEqual(["light", "widget"]);
    expect(useTokenStore.getState().tree.map((node) => node.label)).toEqual(["text", "widget"]);

    useTokenStore.getState().setActiveMode("mode_white");
    expect(useTokenStore.getState().activeModeId).toBe("mode_light");
    expect(useTokenStore.getState().filteredTokenIds).toEqual(["light", "widget"]);
  });

  it("keeps unknown document collection order unchanged", () => {
    const collections = [
      makeCollection("b", "B"),
      makeCollection("a", "A"),
    ];

    expect(sortCollectionsForDocument(collections, "unknown")).toBe(collections);
  });
});
