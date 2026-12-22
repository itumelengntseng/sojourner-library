import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signIn } from "./helpers";

test("lineage explorer: canon filter, person card, keyboard navigation, spoiler gating", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Lineage" }).click();
  await expect(page.getByRole("heading", { name: "The Ntseng Lineage" })).toBeVisible();
  const tree = page.getByRole("group", { name: /Family tree/ });
  await expect(tree.getByRole("button", { name: /^Person A, Era One/ })).toBeVisible();
  await expect(tree.getByRole("button", { name: /^Person E/ })).toHaveCount(0); // reveal-gated for guests

  await tree.getByRole("button", { name: /^Person A/ }).click();
  await expect(page.getByTestId("person-card")).toContainText("Person A");
  await expect(page.getByTestId("person-card")).toContainText("Partners");

  // keyboard: down to first child, Enter opens the card
  await tree.getByRole("button", { name: /^Person A/ }).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("person-card")).toContainText(/Person (C|D)/);

  await page.getByRole("radio", { name: "Historically-grounded" }).click();
  await expect(tree.getByRole("button", { name: /^Person C/ })).toHaveCount(0);
  await expect(tree.getByRole("button", { name: /^Person B/ })).toBeVisible();

  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test("owner sees reveal-gated people", async ({ page }) => {
  await signIn(page, "Itu", "threshold");
  await page.goto("/lineage");
  await expect(page.getByRole("group", { name: /Family tree/ }).getByRole("button", { name: /^Person E/ })).toBeVisible();
});
