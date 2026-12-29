import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/** Fails the test on any page error, console error or refused request. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // The browser logs each 4xx itself; the tests cause those on purpose.
    // Firefox also logs that the page's security rules stopped an eval: zod
    // tries one to see whether it may, and carries on without.
    if (
      message.type() === "error" &&
      !/status of 4\d\d|blocked a JavaScript eval/.test(message.text())
    )
      problems.push(message.text());
  });
  return problems;
}

/** Whether the page is as narrow as a phone, where menus fold away. */
export const onPhone = (page: Page) =>
  (page.viewportSize()?.width ?? 1280) < 768;

/**
 * Puts the bars that stay in view while the page scrolls, such as "View
 * order", in their own place, and back. The scan takes whatever such a bar
 * lies over as lost, and a guest only has to scroll. That a bar never hides
 * where the keyboard is has a test of its own (keyboard.spec.ts).
 */
const stickyBars = (page: Page, position: "static" | "") =>
  page.evaluate((to) => {
    for (const one of document.querySelectorAll<HTMLElement>("body *"))
      if (to && getComputedStyle(one).position === "sticky") {
        one.dataset.wasSticky = one.style.position;
        one.style.position = to;
      } else if (!to && one.dataset.wasSticky !== undefined) {
        one.style.position = one.dataset.wasSticky;
        delete one.dataset.wasSticky;
      }
  }, position);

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
  await stickyBars(page, "static");
  const { violations } = await new AxeBuilder({ page })
    .options({
      rules: {
        "target-size": { enabled: true },
        ...Object.fromEntries(
          notApplicable.map((id) => [id, { enabled: false }]),
        ),
      },
    })
    .analyze();
  await stickyBars(page, "");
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
    body: await page.screenshot({ fullPage }),
    contentType: "image/png",
  });
}
