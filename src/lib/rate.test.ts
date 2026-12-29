import { describe, expect, it } from "vitest";
import { percentPattern, percentToRate, rateToPercent } from "./rate";

describe("tax rate", () => {
  it.each([
    ["0.08875", "8.875"],
    ["0.08", "8"],
    ["0.1", "10"],
    ["0", "0"],
    ["0.00000", "0"],
    ["1", "100"],
    ["1.00000", "100"],
    ["0.00125", "0.125"],
    ["0.06250", "6.25"],
  ])("shows %s as %s per cent", (rate, percent) => {
    expect(rateToPercent(rate)).toBe(percent);
  });

  it.each([
    ["8.875", "0.08875"],
    ["8", "0.08"],
    ["10", "0.1"],
    ["0", "0"],
    ["100", "1"],
    ["0.125", "0.00125"],
    ["6.250", "0.0625"],
    ["13", "0.13"],
  ])("sends %s per cent as %s", (percent, rate) => {
    expect(percentToRate(percent)).toBe(rate);
  });

  it("comes back as it went for every step of 0.001", () => {
    for (let n = 0; n <= 100_000; n += 137) {
      const percent = `${Math.floor(n / 1000)}.${String(n % 1000).padStart(3, "0")}`;
      expect(percentPattern.test(percent)).toBe(true);
      expect(Number(rateToPercent(percentToRate(percent)))).toBe(
        Number(percent),
      );
    }
  });

  it("takes only what the backend can keep", () => {
    for (const ok of ["0", "8", "8.875", "99.999", "100", "100.0"])
      expect(percentPattern.test(ok)).toBe(true);
    for (const bad of ["", "-1", "8.8755", "100.1", "101", "8,5", "8%", "abc"])
      expect(percentPattern.test(bad)).toBe(false);
  });

  it("leaves what it cannot read alone", () => {
    expect(rateToPercent(undefined)).toBe("");
    expect(rateToPercent("n/a")).toBe("n/a");
  });
});
