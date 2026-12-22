import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { signIn } from "./helpers";

test("ledger shows history, time, streak and exports notes as Markdown", async ({ page }) => {
  await signIn(page, "Palesa");
  // seed a reading session + a highlight through the real UI-backed store (localStorage)
  await page.goto("/works/queenpin");
  await page.getByRole("button", { name: "Check out" }).click();
  await expect(page).toHaveURL(/\/read\/queenpin/);
  await page.evaluate(() => {
    const id = Object.keys(localStorage).find((k) => k.endsWith(":loans"))!.split(":")[1];
    const at = new Date().toISOString();
    localStorage.setItem(`sl:${id}:sessions`, JSON.stringify([{ id: "s1", manuscriptKey: "queenpin", workSlug: "queenpin", at, activeSeconds: 1800, wordsRead: 7000 }]));
    localStorage.setItem(`sl:${id}:highlights`, JSON.stringify([{ id: "h1", manuscriptKey: "queenpin", workSlug: "queenpin", chapterIndex: 0, startWord: 0, endWord: 3, text: "Placeholder text", note: "Keep.", color: "ochre", createdAt: at }]));
  });
  await page.getByRole("link", { name: "Ledger" }).click();
  await expect(page.getByTestId("ledger-stats")).toContainText("30 min");
  await expect(page.getByTestId("ledger-stats")).toContainText("1 day");
  await expect(page.getByRole("cell", { name: /Queenpin/ })).toBeVisible();
  await expect(page.getByText("on loan")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export notes (Markdown)" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^sojourner-notes-\d{4}-\d{2}-\d{2}\.md$/);
  const md = fs.readFileSync((await download.path())!, "utf8");
  expect(md).toContain("## Queenpin — Itumeleng Ntseng");
  expect(md).toContain("> Placeholder text\n\nKeep.");
});
