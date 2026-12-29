import { expect, type Locator, type Page, test } from "@playwright/test";

/** The key that goes to the next control, links included. */
export const nextKey = () =>
  // Safari's Tab passes over links unless a setting is on. Option and Tab
  // reaches every control, whatever the setting.
  test.info().project.use.defaultBrowserType === "webkit" ? "Alt+Tab" : "Tab";

/**
 * The control the keyboard is on, and what is wrong with how it shows: no
 * mark that it is the one, or something else lying over all of it (WCAG 2.2
 * AA, 2.4.7 and 2.4.11).
 */
export async function stop(page: Page) {
  return page.evaluate(() => {
    const here = document.activeElement as HTMLElement | null;
    if (!here || here === document.body) return undefined;
    const name = (
      here.getAttribute("aria-label") ??
      (here as HTMLInputElement).labels?.[0]?.textContent ??
      here.textContent ??
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60);
    const what = `${here.tagName.toLowerCase()} "${name}"`;

    // A hidden radio button or switch shows its mark on what stands for it.
    const seen = (one: Element | null | undefined) => {
      if (!one) return false;
      const box = one.getBoundingClientRect();
      return box.width > 2 && box.height > 2;
    };
    const drawn = [
      here,
      here.nextElementSibling,
      here.closest("label"),
      here.parentElement,
    ].filter(seen) as Element[];
    const marked = drawn.some((one) => {
      const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(one);
      return (
        (outlineStyle !== "none" && Number.parseFloat(outlineWidth) >= 1) ||
        boxShadow !== "none"
      );
    });

    // Something of the control must be there to see: a few points of it are
    // asked what lies on top.
    const shown = seen(here) ? here : (drawn[0] ?? here);
    const box = shown.getBoundingClientRect();
    const covered = ![0.05, 0.25, 0.5, 0.75, 0.95].some((x) =>
      [0.1, 0.5, 0.9].some((y) => {
        const top = document.elementFromPoint(
          box.left + box.width * x,
          box.top + box.height * y,
        );
        return top && (shown.contains(top) || top.contains(shown));
      }),
    );
    return {
      what,
      wrong: [
        ...(marked ? [] : [`${what} does not show that it is chosen`]),
        ...(covered ? [`${what} is covered or off the screen`] : []),
      ],
    };
  });
}

/** What is wrong with the stop, once scrolling to it and fades have ended. */
async function settled(page: Page) {
  let now = await stop(page);
  for (let look = 0; look < 8 && now?.wrong.length; look++) {
    await page.waitForTimeout(80);
    now = await stop(page);
  }
  return now?.wrong ?? [];
}

/** Goes from control to control until this one, as a person does. */
export async function tabTo(page: Page, control: Locator, most = 120) {
  for (let presses = 0; presses < most; presses++) {
    await page.keyboard.press(nextKey());
    if (
      await control
        .evaluate((one) => one === document.activeElement, null, {
          timeout: 1_000,
        })
        .catch(() => false)
    ) {
      expect.soft(await settled(page)).toEqual([]);
      return;
    }
  }
  throw new Error(`${control} is not reached in ${most} presses of the key`);
}

/**
 * Goes through every control of the page once, and says what is wrong on the
 * way: a control that does not show it is chosen, one that is covered, or a
 * place the keyboard cannot leave.
 */
export async function walk(page: Page, most = 250) {
  const wrong = new Set<string>();
  let before = "";
  let same = 0;
  let stops = 0;
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
  for (let presses = 0; presses < most; presses++) {
    await page.keyboard.press(nextKey());
    const place = await page.evaluate(() => {
      const here = document.activeElement;
      if (!here || here === document.body) return "";
      if (here.hasAttribute("data-walked")) return "seen";
      here.setAttribute("data-walked", "");
      return `${here.tagName} ${Math.random()}`;
    });
    // Off the end of the page, or round to the start of it.
    if (!place && stops) break;
    if (place === "seen") {
      if (await page.evaluate(() => document.querySelector("[role=dialog]")))
        break;
      same = before === "seen" ? same + 1 : 1;
      before = place;
      if (same > 2) break;
      continue;
    }
    before = place;
    if (!place) continue;
    stops++;
    for (const one of await settled(page)) wrong.add(one);
  }
  // Whatever a mouse can press has to be on the way round. One radio button
  // of a group is: the arrow keys go to the others.
  const missed = await page.evaluate(() => {
    const names: string[] = [];
    for (const one of document.querySelectorAll<HTMLElement>(
      "a[href], button, input:not([type=radio]), select, textarea, summary",
    )) {
      const walked = one.hasAttribute("data-walked");
      one.removeAttribute("data-walked");
      if (walked || one.tabIndex < 0 || one.matches(":disabled")) continue;
      if (one.closest("[inert], [aria-hidden=true]")) continue;
      const box = one.getBoundingClientRect();
      if (box.width < 2 || !one.checkVisibility({ visibilityProperty: true }))
        continue;
      names.push(
        `${one.tagName.toLowerCase()} "${(one.getAttribute("aria-label") ?? one.textContent ?? "").trim().slice(0, 60)}" is not reached`,
      );
    }
    for (const one of document.querySelectorAll("[data-walked]"))
      one.removeAttribute("data-walked");
    return names;
  });
  if (stops < most - 1) for (const one of missed) wrong.add(one);
  return { stops, wrong: [...wrong] };
}
