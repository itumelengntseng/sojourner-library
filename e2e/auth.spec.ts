import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("unauthenticated visitors are sent to the membership desk", async ({ page }) => {
  await page.goto("/ledger");
  await expect(page).toHaveURL(/\/card\?next=%2Fledger/);
  await expect(page.getByRole("heading", { name: "The Sojourner Library" })).toBeVisible();
});

test("a wrong access code is refused", async ({ page }) => {
  await page.goto("/card");
  await page.getByLabel("Reader's name").fill("Stranger");
  await page.getByLabel("Access code").fill("open sesame");
  await page.getByRole("button", { name: /present card/i }).click();
  await expect(page.getByText("That access code does not open the library.")).toBeVisible();
  await expect(page).toHaveURL(/\/card/);
});

test("a reader enters with a card, returns to the page they wanted, and can leave", async ({ page }) => {
  await page.goto("/halls");
  await page.getByLabel("Reader's name").fill("Naledi");
  await page.getByLabel("Access code").fill("lamplight");
  await page.getByRole("button", { name: /present card/i }).click();
  await expect(page).toHaveURL(/\/halls$/);
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/card/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/card/);
});

test("owner sees the owner's room link; guests do not", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Owner's room" })).toHaveCount(0);
  await page.getByRole("button", { name: "Leave" }).click();
  await signIn(page, "Itu", "threshold");
  await expect(page.getByRole("link", { name: "Owner's room" })).toBeVisible();
});

test("a forged card cookie is rejected", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "sl_card", value: "eyJpZCI6IngifQ.forged", url: baseURL! }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/card/);
});
