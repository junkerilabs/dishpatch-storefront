import type { Page } from "@playwright/test";

/** The demo restaurant with the bot check on (see mock-api.ts). */
export const guarded = "http://guarded.localhost:3100";

/**
 * Stands in for Cloudflare's script, whose real check a person has to do. As
 * the real one it draws a frame from Cloudflare's own address, so a page
 * whose security rules refuse that frame fails here too. In the frame is a
 * button. A press gives a token that says which form it was made on, and the
 * mock backend takes each token once and only on that form.
 */
const script = `
(() => {
  const widgets = {};
  let made = 0;
  const draw = (id) => {
    const { box, options } = widgets[id];
    const [width, height] = options.size === "compact" ? [150, 140] : [300, 65];
    const frame = document.createElement("iframe");
    frame.title = "Security check";
    frame.src = "https://challenges.cloudflare.com/stand-in";
    frame.style.cssText =
      "display:block;border:0;width:" + width + "px;height:" + height + "px";
    box.replaceChildren(frame);
    widgets[id].frame = frame;
    options["before-interactive-callback"]?.();
  };
  addEventListener("message", ({ source, data }) => {
    if (data !== "stand-in: pressed") return;
    for (const { frame, options } of Object.values(widgets))
      if (frame.contentWindow === source)
        options.callback(
          [options.action ?? "any", Date.now(), Math.random()].join("-"),
        );
  });
  window.turnstile = {
    render(box, options) {
      const id = "widget-" + ++made;
      widgets[id] = { box, options };
      draw(id);
      return id;
    },
    reset: draw,
    remove(id) {
      widgets[id]?.box.replaceChildren();
      delete widgets[id];
    },
    getResponse() {},
    isExpired: () => false,
  };
  window[new URL(document.currentScript.src).searchParams.get("onload")]?.();
})();`;

const frame = `<!doctype html>
<html lang="en">
<title>Security check</title>
<style>
  body { margin: 0 }
  button {
    display: block; box-sizing: border-box; width: 100vw; height: 100vh;
    border: 1px solid #767676; background: #fff; color: #222; font-size: 14px;
  }
</style>
<button type="button">Verify you are human</button>
<script>
  const button = document.querySelector("button");
  button.onclick = () => {
    button.textContent = "Success!";
    button.disabled = true;
    parent.postMessage("stand-in: pressed", "*");
  };
</script>
</html>`;

export const standInForTurnstile = (page: Page) =>
  page.route("https://challenges.cloudflare.com/**", (route) =>
    route.request().resourceType() === "script"
      ? route.fulfill({ contentType: "text/javascript", body: script })
      : route.fulfill({ contentType: "text/html", body: frame }),
  );

/** The stand-in's frame on the page, and the button inside it. */
export const checkFrame = (page: Page) =>
  page.locator('iframe[title="Security check"]');
export const checkButton = (page: Page) =>
  checkFrame(page)
    .contentFrame()
    .getByRole("button", { name: "Verify you are human" });
