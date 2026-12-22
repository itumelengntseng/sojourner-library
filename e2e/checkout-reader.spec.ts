import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("borrow → due slip → read → bookmark persists → renew → return", async ({ page }) => {
  await signIn(page, "Lerato");
  await page.goto("/read/atlas-1");
  await expect(page.getByTestId("reader-locked")).toContainText("This book is on the shelf");

  await page.goto("/works/atlas-1");
  await page.getByText("One hour").click();
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/read\/atlas-1/);
  await expect(page.getByTestId("reader-text")).toContainText("Chapter 1");

  // read into chapter 2 via the footer, then scroll a bit
  await page.getByRole("button", { name: "Next chapter" }).click();
  await expect(page.getByTestId("chapter-left")).toContainText("Chapter 2");
  await page.mouse.wheel(0, 1500);
  await page.waitForTimeout(1500);

  await page.reload();
  await expect(page.getByTestId("chapter-left")).toContainText("Chapter 2");

  // front hall shows the slip
  await page.goto("/");
  await expect(page.getByTestId("due-slip")).toContainText("Atlas of the Invisible · Volume I");

  await page.goto("/works/atlas-1");
  const due1 = await page.getByTestId("due-at").getAttribute("datetime");
  await page.getByRole("button", { name: "Renew" }).click();
  await expect(page.getByTestId("due-at")).not.toHaveAttribute("datetime", due1!);
  await expect(page.getByTestId("due-slip")).toContainText("renewed 1×");
  await page.getByRole("button", { name: "Return to shelf" }).click();
  await expect(page.getByRole("button", { name: "Check out" })).toBeVisible();
});

test("theme, paged mode and position survive mode switches", async ({ page }) => {
  await signIn(page, "Thabo");
  await page.goto("/works/queenpin");
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/read\/queenpin/);
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator(".reader")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to paged mode" }).click();
  await expect(page.getByTestId("page-indicator")).toContainText("Page 1 of");
  await page.getByRole("button", { name: "Next page" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("page-indicator")).toContainText("Page 3 of");
  await page.reload();
  await expect(page.locator(".reader")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByTestId("page-indicator")).toContainText("Page 3 of");
  await page.getByRole("button", { name: "Switch to scroll mode" }).click();
  await expect(page.locator(".reader")).toHaveAttribute("data-mode", "scroll");
});

test("highlight a passage and write a margin note; both survive reload", async ({ page }) => {
  await signIn(page, "Mpho");
  await page.goto("/works/book-of-witnesses");
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/read\/book-of-witnesses/);
  // select words 3..8 of the first paragraph
  await page.evaluate(() => {
    const a = document.querySelector('[data-w="3"]')!;
    const b = document.querySelector('[data-w="8"]')!;
    const r = document.createRange();
    r.setStart(a.firstChild!, 0);
    r.setEnd(b.firstChild!, b.textContent!.length);
    const s = window.getSelection()!;
    s.removeAllRanges();
    s.addRange(r);
    a.parentElement!.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await page.getByRole("button", { name: "Add note" }).click();
  await page.getByLabel("Margin note").fill("Return to this.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator('[data-w="5"][data-hl]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('[data-w="5"][data-hl]')).toHaveCount(1);
  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByRole("dialog", { name: "Notes" })).toContainText("Return to this.");
});
