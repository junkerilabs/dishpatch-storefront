import { expect, test } from "vitest";
import { botCheckKey } from "./bot-check";

test("the key comes under the name the backend sends", () => {
  expect(
    botCheckKey({
      features: { botProtection: true },
      publicKeys: { turnstileSiteKey: "site-key", mapsBrowserKey: "maps" },
    }),
  ).toBe("site-key");
});

test("there is no check when the restaurant has it off, or no key is set", () => {
  expect(
    botCheckKey({
      features: { botProtection: false },
      publicKeys: { turnstileSiteKey: "site-key" },
    }),
  ).toBeUndefined();
  expect(botCheckKey({ features: { botProtection: true } })).toBeUndefined();
  expect(
    botCheckKey({ features: { botProtection: true }, publicKeys: {} }),
  ).toBeUndefined();
  expect(botCheckKey(undefined)).toBeUndefined();
});
