import { test, expect } from "@playwright/test";
import { signIn } from "./helpers";

test("owner's room is owner-only", async ({ page }) => {
  await signIn(page);
  await page.goto("/owner");
  await expect(page).toHaveURL(/\/$/);
});

test("owner validates a manuscript upload (demo desk checks without shelving)", async ({ page }) => {
  await signIn(page, "Itu", "threshold");
  await page.getByRole("link", { name: "Owner's room" }).click();
  await expect(page.getByRole("heading", { name: "The Owner's Room" })).toBeVisible();
  await page.getByLabel("Manuscript file (.md)").setInputFiles({
    name: "bad.md", mimeType: "text/markdown", buffer: Buffer.from("## No frontmatter\n\ntext"),
  });
  await page.getByRole("button", { name: "Check & shelve" }).click();
  await expect(page.getByRole("status").filter({ hasText: "frontmatter" })).toBeVisible();
  await page.getByLabel("Manuscript file (.md)").setInputFiles({
    name: "ok.md", mimeType: "text/markdown",
    buffer: Buffer.from(`---\ntitle: "Test Volume"\nwork: test-volume\ncategory: atlas\n---\n\n## One\n\nalpha beta gamma\n`),
  });
  await page.getByRole("button", { name: "Check & shelve" }).click();
  await expect(page.getByText("Test Volume · single edition · 3 words · 1 chapter")).toBeVisible();
  await expect(page.getByText(/checked but not shelved/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send invitation" })).toBeDisabled();
});
