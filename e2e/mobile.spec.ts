import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test.use({ viewport: { width: 375, height: 740 } });

test("no horizontal scrolling at 375 px on any page", async ({ page }) => {
  await page.goto("/card");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await signIn(page, "Itu", "threshold");
  for (const path of ["/", "/halls", "/halls/atlas", "/works/sojourner-2", "/ledger", "/owner", "/lineage"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
  await page.goto("/works/atlas-1");
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page.getByTestId("reader-text")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "reader").toBeLessThanOrEqual(375);
  await page.getByRole("button", { name: "Switch to paged mode" }).click();
  await expect(page.getByTestId("page-indicator")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth), "paged reader").toBeLessThanOrEqual(375);
});
