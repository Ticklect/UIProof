import { expect, test } from "@playwright/test";
import { PlaywrightWebDriver } from "@tvdoctor/driver-web";
import { createSafeExplorationDriver } from "../src/node-audit-navigation.js";
import { restrictRemoteSelect } from "../src/web-safe-link-runtime.js";

test("reviewed Select opens only the matching local route and never submits its form", async ({ baseURL }) => {
  if (!baseURL) throw Error("Missing test server");
  const target = new URL("/reviewed.html", baseURL).href;
  const browser = new PlaywrightWebDriver();
  await browser.launch({ id: "reviewed-link", launchUri: baseURL });
  try {
    const page = browser.getPage();
    await page.route(target, async route => route.fulfill({
      contentType: "text/html",
      body: `<main><a href="#/details">Open details</a>
        <form><button id="connect" type="submit">Connect</button></form></main>
        <script>
          document.querySelector("a").focus();
          window.addEventListener("hashchange", () => document.querySelector("button").focus());
          document.querySelector("form").onsubmit = event => {
            event.preventDefault();
            document.title = "submitted";
          };
        </script>`,
    }));
    await page.goto(target);
    const guarded = createSafeExplorationDriver(browser);
    const reviewed = restrictRemoteSelect(guarded, browser, target, {
      from: "", href: "#/details", label: "Open details",
    });
    expect((await guarded.press("SELECT")).outcome).toBe("unsupported");
    const link = page.locator("a");
    for (const [attr, value] of [["download", "file"], ["target", "_blank"], ["href", "#/delete"]] as const) {
      await link.evaluate((el, change) => el.setAttribute(change.attr, change.value), { attr, value });
      expect((await reviewed.press("SELECT")).outcome).toBe("unsupported");
      await link.evaluate((el, name) => el.removeAttribute(name), attr);
    }
    await link.evaluate(el => el.setAttribute("href", "#/details"));
    await link.focus();
    expect((await reviewed.press("SELECT")).outcome).toBe("applied");
    await expect(page).toHaveURL(target + "#/details");
    await expect(page.locator("button")).toBeFocused();
    expect((await reviewed.press("SELECT")).outcome).toBe("unsupported");
    expect(await page.title()).toBe("");
  } finally {
    await browser.close();
  }
});
