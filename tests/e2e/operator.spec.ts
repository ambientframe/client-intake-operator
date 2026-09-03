import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

test("canonical operator console is legible", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Client Intake Operator" })).toBeVisible();
  await page.getByRole("button", { name: "Load canonical packet" }).click();
  await expect(page.getByRole("button", { name: /Elena Voss/ })).toBeVisible();
  await page.getByRole("button", { name: /Elena Voss/ }).click();
  await expect(page.getByText("What happened")).toBeVisible();
  await expect(page.getByText("Needs human")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Source evidence" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Normalized record" })).toBeVisible();
  await expect(page.getByText("unresolved").first()).toBeVisible();
  await expect(page.getByText("Budget conflict is unresolved.")).toBeVisible();
  await page.getByRole("button", { name: "PDF worksheet" }).click();
  await expect(page.locator(".source-body")).toContainText(/BUDGET_RANGE|85000/);

  const dir = path.join(process.cwd(), "proof", "screenshots");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${info.project.name}-canonical.png`);
  await page.screenshot({ path: file, fullPage: true });
});

test("narrow viewport stacks source vs normalized without overflow", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Load canonical packet" }).click();
  await expect(page.getByRole("heading", { name: "Client Intake Operator" })).toBeVisible();
  await expect(page.getByText("What happened")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Normalized record" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  expect(overflow).toBe(false);
});
