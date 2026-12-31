import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Notice } from "./notice";

describe("Notice", () => {
  it("展示提示文案", () => {
    render(<Notice>仅 MIUIX 组件私有 Token，请勿调用。</Notice>);
    expect(screen.getByRole("alert")).toHaveTextContent("仅 MIUIX 组件私有 Token，请勿调用。");
  });
});
