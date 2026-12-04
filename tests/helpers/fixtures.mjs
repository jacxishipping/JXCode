import { buildFixture } from "../fixtures/legacy-templates.ts";

/**
 * Opens one of the old gallery templates as a saved project (the gallery itself now only has Blank + Meridian).
 * Seeds it into the studio's project list, reloads to the home screen, and opens it like a user would.
 * Drop-in for the old `page.click(".tpl--<id>")`.
 */
export async function openFixture(page, id) {
  const project = buildFixture(id);
  await page.evaluate((p) => {
    const KEY = "nb.projects.v1";
    let list = [];
    try { list = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { /* fresh */ }
    list = [{ id: p.id, name: p.name, updated: Date.now() + 1e6, project: p }, ...list.filter((x) => x.id !== p.id)];
    localStorage.setItem(KEY, JSON.stringify(list));
  }, project);
  await page.reload();
  await page.waitForSelector(".proj__open", { timeout: 5000 });
  await page.locator(".proj", { has: page.locator(".proj__name", { hasText: project.name }) }).first().locator(".proj__open").click();
}
