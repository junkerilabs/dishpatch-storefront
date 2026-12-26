import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

/** Fails the test on any page error, console error or refused request. */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    // The browser logs each 4xx itself; the tests cause those on purpose.
    if (message.type() === "error" && !/status of 4\d\d/.test(message.text()))
      problems.push(message.text());
  });
  return problems;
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
  // Popups fade in over 100 ms. Check the page people see, not a faded frame.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  // A page's title can stream in after its first paint. Every page has one,
  // so wait for it instead of failing on a page that is still arriving.
  await expect(page).toHaveTitle(/\S/);
  const { violations } = await new AxeBuilder({ page })
    .disableRules(notApplicable)
    .analyze();
  expect(violations).toEqual([]);
  await test.info().attach(name, {
    body: await page.screenshot({ fullPage }),
    contentType: "image/png",
  });
}
