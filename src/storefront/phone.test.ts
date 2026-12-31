import { expect, test } from "vitest";
import { fieldWords, readPhone, typedPhone } from "./phone";

test("a local number is read in the restaurant's country", () => {
  expect(readPhone("(217) 555-0123", "US")).toEqual({
    ok: true,
    number: "+12175550123",
  });
  expect(readPhone("217.555.0123", "us")).toEqual({
    ok: true,
    number: "+12175550123",
  });
  expect(readPhone("020 7946 0958", "GB")).toEqual({
    ok: true,
    number: "+442079460958",
  });
  expect(readPhone("984-1234567", "NP")).toEqual({
    ok: true,
    number: "+9779841234567",
  });
});

test("a number that starts with + is read as it stands", () => {
  expect(readPhone("+44 20 7946 0958", "US")).toEqual({
    ok: true,
    number: "+442079460958",
  });
  expect(readPhone("+1 217 555 0123", undefined)).toEqual({
    ok: true,
    number: "+12175550123",
  });
});

test("a short number is caught in plain words", () => {
  const read = readPhone("484753294", "US");
  expect(read).toEqual({
    ok: false,
    message:
      "That number is too short. Enter the full number with its area code, such as (201) 555-0123.",
  });
});

test("a long or wrong number is caught in plain words", () => {
  const long = readPhone("217 555 0123 4567 89", "US");
  expect(long.ok).toBe(false);
  expect(!long.ok && long.message).toMatch(/too long/);
  const wrong = readPhone("(000) 000-0000", "US");
  expect(wrong.ok).toBe(false);
  expect(!wrong.ok && wrong.message).toMatch(/not a valid phone number/);
  const abroad = readPhone("+999 12", "US");
  expect(abroad.ok).toBe(false);
  expect(readPhone("call me", "US").ok).toBe(false);
  expect(readPhone("  ", "US")).toEqual({
    ok: false,
    message: "Enter a phone number.",
  });
});

test("without a country, a local number asks for the country code", () => {
  expect(readPhone("217 555 0123", undefined)).toEqual({
    ok: false,
    message: "Start with + and your country code, such as +1 201 555 0123.",
  });
  expect(readPhone("217 555 0123", "XX").ok).toBe(false);
});

test("no message is ever a programmer's rule", () => {
  for (const typed of [
    "1",
    "484753294",
    "+1",
    "abc",
    "+999 12",
    "0".repeat(30),
  ])
    for (const country of ["US", "GB", "NP", undefined]) {
      const read = readPhone(typed, country);
      expect(read.ok).toBe(false);
      expect(!read.ok && read.message).not.toMatch(/match|\\|\[|\{/);
    }
});

test("a saved number is shown the way it can be typed again", () => {
  expect(typedPhone("+12175550123", "us")).toBe("(217) 555-0123");
  expect(typedPhone("+12175550123", "NP")).toBe("+1 217 555 0123");
  expect(typedPhone("+9779841234567", "NP")).toMatch(/^984/);
  for (const country of ["US", "NP", "GB"])
    for (const number of ["+12175550123", "+9779841234567", "+442079460958"])
      expect(readPhone(typedPhone(number, country), country)).toEqual({
        ok: true,
        number,
      });
});

test("a field the server refused gets plain words", () => {
  expect(fieldWords("guest.phone")).toBe("Enter a valid phone number.");
  expect(fieldWords("email")).toBe("Enter a valid email address.");
  expect(fieldWords("delivery.somethingNew")).toBe(
    "Please check what you entered here.",
  );
  expect(fieldWords(undefined)).toBe("Please check what you entered here.");
});
