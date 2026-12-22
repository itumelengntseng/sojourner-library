import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("an expired loan returns the book to the shelf; bookmark survives; re-borrow resumes", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-05T10:00:00") });
  await signIn(page, "Dineo");
  await page.goto("/works/atlas-2");
  await page.getByText("One hour").click();
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/read\/atlas-2/);
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect(page.getByTestId("chapter-left")).toContainText("Chapter 2");
  await page.clock.runFor(2000);

  // 50 minutes in: due-soon banner offers renewal
  await page.clock.fastForward("50:00");
  await page.clock.runFor(31_000);
  await expect(page.getByRole("status").filter({ hasText: "Due back soon" })).toBeVisible();

  // past due: the book goes back to the shelf
  await page.clock.fastForward("15:00");
  await page.clock.runFor(31_000);
  await expect(page.getByTestId("reader-locked")).toContainText("Returned to the shelf");
  await expect(page.getByTestId("due-slip")).toContainText("Returned");

  // borrow again → resumes at the bookmark
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page.getByTestId("chapter-left")).toContainText("Chapter 2");
});
