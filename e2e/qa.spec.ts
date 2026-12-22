import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn } from "./helpers";

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}

test("membership desk has no WCAG A/AA violations", async ({ page }) => {
  await page.goto("/card");
  expect(await axe(page)).toEqual([]);
});

test("library pages have no WCAG A/AA violations", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, "Itu", "threshold");
  for (const path of ["/", "/halls", "/halls/sojourner", "/works/sojourner-1", "/ledger", "/owner"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await axe(page), path).toEqual([]);
  }
  await page.goto("/works/queenpin");
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page.getByTestId("reader-text")).toBeVisible();
  for (const theme of ["Light", "Sepia", "Dark"]) {
    await page.getByRole("radio", { name: theme }).click();
    expect(await axe(page), `reader ${theme}`).toEqual([]);
  }
});
