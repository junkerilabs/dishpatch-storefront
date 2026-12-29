/**
 * A tax rate travels as a fraction ("0.08875") and is typed as a per cent
 * ("8.875"). The point is moved in the text itself, so no digit is rounded.
 */
function movePoint(value: string, places: number) {
  const [whole, fraction = ""] = value.split(".");
  let digits = whole + fraction;
  let point = whole.length + places;
  if (point < 1) {
    digits = "0".repeat(1 - point) + digits;
    point = 1;
  }
  if (point > digits.length) digits = digits.padEnd(point, "0");
  const before = digits.slice(0, point).replace(/^0+(?=\d)/, "");
  const after = digits.slice(point).replace(/0+$/, "");
  return after ? `${before}.${after}` : before;
}

const decimal = /^\d+(\.\d+)?$/;

/** "0.08875" becomes "8.875". Anything that is not a number stays as it is. */
export function rateToPercent(rate: string | undefined) {
  if (rate === undefined) return "";
  return decimal.test(rate) ? movePoint(rate, 2) : rate;
}

/** Up to 100, with at most three decimals: what the backend can keep. */
export const percentPattern = /^(100(\.0{1,3})?|\d{1,2}(\.\d{1,3})?)$/;

/** "8.875" becomes "0.08875". */
export function percentToRate(percent: string) {
  return movePoint(percent, -2);
}
