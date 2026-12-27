import { expect, test } from "vitest";
import {
  errorPage,
  notAnsweringPage,
  notFoundPage,
  recalledLook,
  rememberLook,
} from "./system-page";

const look = {
  name: "Tom & Jerry’s <Diner>",
  css: ":root{--sf-bg:#fff}",
  fontsHref: "/theme-fonts/corner.css",
  phone: "+12175550100",
  phoneLabel: "(217) 555-0100",
};

test("each page answers with its own status", async () => {
  expect(notFoundPage(look).status).toBe(404);
  expect(notFoundPage(undefined).status).toBe(404);
  expect(errorPage(look, "req-1", "/").status).toBe(500);
  expect(errorPage(undefined, "req-1", "/").status).toBe(500);
  expect(notAnsweringPage(look, "/").status).toBe(503);
  expect(notAnsweringPage(undefined, "/").status).toBe(503);
});

test("a themed page names the restaurant, its phone and the menu, and stays out of search", async () => {
  const html = await notFoundPage(look).text();
  expect(html).toContain(
    "<title>We can’t find that page · Tom &amp; Jerry’s &lt;Diner&gt;</title>",
  );
  expect(html).toContain('<meta name="robots" content="noindex">');
  expect(html).toContain('href="/menu">Back to the menu</a>');
  expect(html).toContain('href="tel:+12175550100">Call (217) 555-0100</a>');
  // The restaurant's name is text, never markup.
  expect(html).not.toContain("<Diner>");
});

test("an error page shows the request id; a missing page has none", async () => {
  expect(await errorPage(look, "req-8f3a", "/cart").text()).toContain(
    "give this reference: <code>req-8f3a</code>",
  );
  expect(await errorPage(undefined, "req-8f3a", "/cart").text()).toContain(
    "<code>req-8f3a</code>",
  );
  expect(await errorPage(look, undefined, "/cart").text()).not.toContain(
    "reference",
  );
  expect(await notFoundPage(look).text()).not.toContain("reference");
});

test("without a phone number there is no button to call, and no promise of one", async () => {
  const html = await notAnsweringPage(
    { ...look, phone: undefined, phoneLabel: undefined },
    "/",
  ).text();
  expect(html).not.toContain("tel:");
  expect(html).not.toContain("call us");
  // A number that is not one never becomes a link.
  expect(
    await notFoundPage({ ...look, phone: "javascript:alert(1)" }).text(),
  ).not.toContain("tel:");
});

test("only so many looks are remembered, the newest", () => {
  for (let n = 0; n <= 500; n++) rememberLook(`host-${n}.example`, look);
  expect(recalledLook("host-0.example")).toBeUndefined();
  expect(recalledLook("host-500.example")).toBe(look);
  expect(recalledLook(null)).toBeUndefined();
});
