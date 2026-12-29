import { expect, type Locator, type Page, test } from "@playwright/test";

/** The key that goes to the next control, or the one before; links included. */
const key = (back = false) => {
  // Safari's Tab passes over links unless a setting is on. Option and Tab
  // reaches every control, whatever the setting.
  const safari = test.info().project.use.defaultBrowserType === "webkit";
  return `${safari ? "Alt+" : ""}${back ? "Shift+" : ""}Tab`;
};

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
    // The small calendar or clock inside a date or time field is a stop too,
    // and the browser draws its mark.
    const itsButton =
      /^(date|time)$/.test((here as HTMLInputElement).type) &&
      !here.matches(":focus-visible");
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
    const { left, right, top: above, bottom } = shown.getBoundingClientRect();
    // Only the part on the screen: a long list can be a stop as a whole.
    const x0 = Math.max(left, 0);
    const y0 = Math.max(above, 0);
    const wide = Math.min(right, innerWidth) - x0;
    const high = Math.min(bottom, innerHeight) - y0;
    const inTheWay = new Set<string>();
    const covered = ![0.05, 0.25, 0.5, 0.75, 0.95].some((x) =>
      [0.1, 0.5, 0.9].some((y) => {
        const top =
          wide > 0 && high > 0
            ? document.elementFromPoint(x0 + wide * x, y0 + high * y)
            : null;
        if (top && (shown.contains(top) || top.contains(shown))) return true;
        inTheWay.add(
          top
            ? `${top.tagName.toLowerCase()} "${(top.textContent ?? "").trim().slice(0, 30)}"`
            : "the edge of the screen",
        );
        return false;
      }),
    );
    return {
      what,
      wrong: [
        ...(marked || itsButton
          ? []
          : [`${what} does not show that it is chosen`]),
        ...(covered
          ? [`${what} is behind ${[...inTheWay].slice(0, 2).join(" and ")}`]
          : []),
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
  let presses = 0;
  let nowhere = 0;
  while (presses < most && nowhere < 20) {
    await page.keyboard.press(key());
    // Off the page the keyboard is in the browser's own bar. From there the
    // next key goes to the page's first control, but not in every test browser.
    // A page that still arrives can lose the keyboard too.
    if (!(await stop(page))) {
      if (++nowhere > 1) {
        await page.waitForTimeout(100);
        await putAt(page, "start");
      }
      continue;
    }
    presses++;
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
  throw new Error(
    `${control} is not reached in ${most} presses of the key. It is on ${(await stop(page))?.what ?? "nothing"}.`,
  );
}

/**
 * Puts the keyboard before the page's first control or after its last one,
 * not where the last test step left it.
 */
async function putAt(page: Page, end: "start" | "end") {
  await page.evaluate((last) => {
    document.querySelector("[data-edge]")?.remove();
    const edge = document.createElement("span");
    edge.tabIndex = -1;
    edge.dataset.edge = "";
    const inside = document.querySelector("[role=dialog]") ?? document.body;
    if (last) inside.append(edge);
    else inside.prepend(edge);
    edge.focus({ preventScroll: true });
    window.scrollTo(0, last ? document.documentElement.scrollHeight : 0);
  }, end === "end");
}

/**
 * Goes through every control of the page, from the top or, backwards, from the
 * end, and says what is wrong on the way: a control that does not show it is
 * chosen, one that is behind something, or one never reached.
 */
export async function walk(page: Page, { back = false, most = 250 } = {}) {
  const first = await goThrough(page, back, most);
  if (!first.wrong.length) return first;
  // A page's fault is there every time. Safari's engine without a window now
  // and then loses its place, each time somewhere else.
  const { wrong } = await goThrough(page, back, most);
  return { ...first, wrong: first.wrong.filter((one) => wrong.includes(one)) };
}

async function goThrough(page: Page, back: boolean, most: number) {
  const wrong = new Set<string>();
  let stops = 0;
  let again = 0;
  await putAt(page, back ? "end" : "start");
  for (let presses = 0; presses < most && again < 3; presses++) {
    await page.keyboard.press(key(back));
    const place = await page.evaluate(() => {
      const here = document.activeElement;
      document.querySelector("[data-edge]")?.remove();
      const same = here?.getAttribute("data-walked") === "now";
      if (same) return "same";
      for (const one of document.querySelectorAll("[data-walked=now]"))
        one.setAttribute("data-walked", "");
      if (!here || here === document.body) return "none";
      const seen = here.hasAttribute("data-walked");
      here.setAttribute("data-walked", "now");
      return seen ? "seen" : "new";
    });
    // A date is one control with a stop for its day, its month and its year.
    if (place === "same") continue;
    // Off the end of the page, or round to its start again.
    if (place === "none" && stops) break;
    if (place !== "new") {
      again++;
      continue;
    }
    again = 0;
    stops++;
    for (const one of await settled(page)) wrong.add(one);
  }
  // Whatever a mouse can press has to be on the way round. One radio button
  // of a group is: the arrow keys go to the others.
  // Safari's keys pass over a colour picker; its code can be typed beside it.
  const skip = key() === "Tab" ? "" : ":not([type=color])";
  const missed = await page.evaluate((notColour) => {
    const names: string[] = [];
    const inside = document.querySelector("[role=dialog]") ?? document;
    for (const one of inside.querySelectorAll<HTMLElement>(
      `a[href], button, input:not([type=radio])${notColour}, select, textarea, summary`,
    )) {
      if (one.hasAttribute("data-walked") || one.tabIndex < 0) continue;
      if (
        one.matches(":disabled") ||
        one.closest("[inert], [aria-hidden=true]")
      )
        continue;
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
  }, skip);
  if (stops < most) for (const one of missed) wrong.add(one);
  return { stops, wrong: [...wrong] };
}
