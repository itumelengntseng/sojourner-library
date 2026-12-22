import { expect, type Page } from "@playwright/test";

export async function signIn(page: Page, name = "Test Reader", code = "lamplight") {
  await page.goto("/card");
  await page.getByLabel("Reader's name").fill(name);
  await page.getByLabel("Access code").fill(code);
  await page.getByRole("button", { name: /present card/i }).click();
  await expect(page.getByTestId("member-name")).toHaveText(name);
}
export const signInOwner = (page: Page) => signIn(page, "Itu", "threshold");
