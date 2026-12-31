import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/** Fails the test on any page error, console error or refused request. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // The browser logs each 4xx itself; the tests cause those on purpose.
    // Firefox also logs that the page's security rules stopped an eval: zod
    // tries one to see whether it may, and carries on without. And it logs a
    // font that was still loading when the test went to the next page.
    if (
      message.type() === "error" &&
      !/status of 4\d\d|blocked a JavaScript eval|downloadable font: download failed.*status=2152398850/.test(
        message.text(),
      )
    )
      problems.push(message.text());
  });
  return problems;
}

/** Whether the page is as narrow as a phone, where menus fold away. */
export const onPhone = (page: Page) =>
  (page.viewportSize()?.width ?? 1280) < 768;

/**
 * Lays the page out in full for the scan, and back. A bar that stays in view
 * while the page scrolls, such as "View order", goes to its own place: the
 * scan takes whatever it lies over as lost, and a guest only has to scroll.
 * Parts the browser leaves out until they are near are drawn, or the page
 * would move under the scan. That a bar never hides where the keyboard is has
 * a test of its own (keyboard.spec.ts).
 */
const laidOut = (page: Page, inFull: boolean) =>
  page.evaluate((full) => {
    for (const one of document.querySelectorAll<HTMLElement>("body *")) {
      const { position, contentVisibility } = getComputedStyle(one);
      if (!full) {
        if (one.dataset.wasStyle === undefined) continue;
        one.setAttribute("style", one.dataset.wasStyle);
        if (!one.dataset.wasStyle) one.removeAttribute("style");
        delete one.dataset.wasStyle;
      } else if (position === "sticky" || contentVisibility === "auto") {
        one.dataset.wasStyle = one.getAttribute("style") ?? "";
        if (position === "sticky") one.style.position = "static";
        one.style.contentVisibility = "visible";
      }
    }
  }, inFull);

/** The page as people see it: fades ended, and nothing under the mouse. */
async function atRest(page: Page) {
  await page.mouse.move(0, 0);
  // Popups fade in over 100 ms. Check the page people see, not a faded frame.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
}

/**
 * What the accessibility scan finds on the page as it is now, a line for each
 * place. The size of what a finger has to hit is part of WCAG 2.2 AA, and the
 * scan leaves it out unless asked.
 */
export async function faults(page: Page, notApplicable: string[] = []) {
  await atRest(page);
  await laidOut(page, true);
  const { violations } = await new AxeBuilder({ page })
    // Base UI's own stops around an open popup. They pass the keyboard on to
    // the popup or the page at once, so nobody is ever left on one.
    .exclude("[data-base-ui-focus-guard]")
    .options({
      rules: {
        "target-size": { enabled: true },
        ...Object.fromEntries(
          notApplicable.map((id) => [id, { enabled: false }]),
        ),
      },
    })
    .analyze();
  await laidOut(page, false);
  return violations.flatMap(({ id, nodes }) =>
    nodes.map(
      ({ target, html, any, all, none }) =>
        `${id}: ${target.join(" ")} ${html.slice(0, 160)} (${[...any, ...all, ...none].map(({ message }) => message).join("; ")})`,
    ),
  );
}

/**
 * Scans the page for accessibility problems once its animations have ended,
 * and keeps a screenshot with the test's report.
 */
export async function checkPage(
  page: Page,
  name: string,
  fullPage = true,
  /** Rules that cannot apply, such as one header a page on a page of twelve. */
  notApplicable: string[] = [],
) {
  await atRest(page);
  // A page's title can stream in after its first paint. Every page has one,
  // so wait for it instead of failing on a page that is still arriving.
  await expect(page).toHaveTitle(/\S/);
  // Soft, so that one run names every fault on every page it opens.
  expect.soft(await faults(page, notApplicable), name).toEqual([]);
  await test.info().attach(name, {
    body: await page.evaluate(() => window.scrollTo(0, 0)).then(() => page.screenshot({ fullPage })),
    contentType: "image/png",
  });
}
