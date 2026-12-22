import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("front hall shows one animated cover per work, with the author on every one", async ({ page }) => {
  await signIn(page);
  const covers = page.getByRole("list", { name: "Books in the viewing room" }).getByRole("listitem");
  await expect(covers).toHaveCount(7); // drafts are not in the viewing room
  for (const li of await covers.all()) await expect(li).toContainText("Itumeleng Ntseng");
  await expect(page.getByRole("link", { name: /Book One Itumeleng Ntseng/ })).toBeVisible();
});

test("halls list shelves; drafts hall is owner-only", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Halls", exact: true }).click();
  await expect(page.getByRole("heading", { name: "The Sojourner Wing" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "The Workroom" })).toHaveCount(0);
  const res = await page.goto("/halls/drafts");
  expect(res?.status()).toBe(404);
  await page.goto("/halls/atlas");
  await expect(page.getByRole("heading", { level: 1, name: "The Atlas Room" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Atlas of the Invisible · Volume I Itumeleng Ntseng/ }).first()).toBeVisible();
});

test("guests cannot open owner-only drafts by URL", async ({ page }) => {
  await signIn(page);
  expect((await page.goto("/works/draft-untitled"))?.status()).toBe(404);
  expect((await page.goto("/read/draft-untitled"))?.status()).toBe(404);
});

test("book detail: stats, canon toggle changes counts, synopsis placeholder", async ({ page }) => {
  await signIn(page);
  await page.goto("/works/sojourner-1");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Sojourner Trilogy · Book One");
  await expect(page.getByText("Synopsis forthcoming")).toBeVisible();
  const hist = await page.getByTestId("word-count").textContent();
  await page.getByRole("radio", { name: "Composite canon" }).click();
  await expect(page.getByTestId("word-count")).not.toHaveText(hist!);
  await expect(page.getByTestId("time-widgets")).toContainText("230 wpm");
});

test("librarian answers natural-language questions", async ({ page }) => {
  await signIn(page);
  await page.goto("/works/queenpin");
  await page.getByLabel("Ask the librarian").fill("can I finish by Friday?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByTestId("librarian-answer")).toHaveText(/(Yes|Possible|Not by)/);
  await page.getByRole("button", { name: "Time left in this chapter" }).click();
  await expect(page.getByTestId("librarian-answer")).toContainText("left in Chapter 1");
});
