import { test, expect } from "@playwright/test";

test.describe("Design Token Viewer", () => {
  test("loads the default HyperOS 5 token document", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "HyperOS 5" })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole("button", { name: "Semantic Token" })).toBeVisible();

    await page.getByRole("button", { name: "导出" }).click();
    const source = page.getByRole("button", { name: "选择导出来源" });
    const currentCount = await page.getByTestId("export-token-count").textContent();
    await source.click();
    await page.getByRole("menuitemradio", { name: "当前 Token 表" }).click();
    await expect(source).toHaveText("当前 Token 表");
    await expect(page.getByTestId("export-token-count")).not.toHaveText(currentCount ?? "");
  });

  test("hides edit and delete actions and shows the Component Token notice", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Semantic Token" })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText("仅 MIUIX 组件私有 Token，请勿调用。")).toHaveCount(0);

    await page.getByRole("button", { name: "Component Token" }).click();
    await expect(page.getByText("仅 MIUIX 组件私有 Token，请勿调用。")).toBeVisible();

    const firstRow = page.locator("tr[data-token-id]").first();
    await expect(firstRow).toBeVisible();
    await firstRow.click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "复制名称" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "编辑详情" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "编辑分组" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "删除 Token" })).toHaveCount(0);
  });
});
