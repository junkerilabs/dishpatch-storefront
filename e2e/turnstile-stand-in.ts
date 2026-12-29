import type { Page } from "@playwright/test";

/** The demo restaurant with the bot check on (see mock-api.ts). */
export const guarded = "http://guarded.localhost:3100";

/**
 * Stands in for Cloudflare's script, whose real check a test cannot do. It
 * draws a box of the real one's size with a button in it. A press gives a
 * token that says which form it was made on, and the mock backend takes each
 * token once and only on that form.
 */
const script = `
(() => {
  const widgets = {};
  let made = 0;
  const draw = (id) => {
    const { box, options } = widgets[id];
    const [width, height] = options.size === "compact" ? [150, 140] : [300, 65];
    box.innerHTML = "";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Verify you are human";
    button.style.cssText =
      "box-sizing:border-box;border:1px solid #767676;background:#fff;color:#222;font-size:14px;width:" +
      width + "px;height:" + height + "px";
    button.onclick = () => {
      button.textContent = "Success!";
      button.disabled = true;
      options.callback([options.action, Date.now(), Math.random()].join("-"));
    };
    box.append(button);
    options["before-interactive-callback"]?.();
  };
  window.turnstile = {
    render(box, options) {
      const id = "widget-" + ++made;
      widgets[id] = { box, options };
      draw(id);
      return id;
    },
    reset: draw,
    remove(id) {
      if (widgets[id]) widgets[id].box.innerHTML = "";
      delete widgets[id];
    },
    getResponse() {},
    isExpired: () => false,
  };
  window[new URL(document.currentScript.src).searchParams.get("onload")]?.();
})();`;

export const standInForTurnstile = (page: Page) =>
  page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: script }),
  );
