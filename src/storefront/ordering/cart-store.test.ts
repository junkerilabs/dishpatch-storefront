import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  cartCount,
  cartKey,
  readCart,
  useCart,
  withChangedLine,
  withLine,
} from "./cart-store";

afterEach(() => localStorage.clear());

const line = (itemId: string, rest = {}) => ({
  itemId,
  choiceIds: [] as string[],
  quantity: 1,
  ...rest,
});

describe("the saved cart", () => {
  it("reads anything that is not a cart as empty", () => {
    for (const text of [null, "", "not json", "{}", '{"v":2,"lines":[]}'])
      expect(readCart(text).lines).toEqual([]);
    expect(
      readCart(
        JSON.stringify({
          v: 1,
          savedAt: 1,
          lines: [{ key: "a", itemId: "x", choiceIds: [], quantity: 0 }],
        }),
      ).lines,
    ).toEqual([]);
  });

  it("raises the quantity when the same dish with the same choices is added", () => {
    const first = withLine([], line("momo", { choiceIds: ["a", "b"] }));
    const again = withLine(
      first,
      line("momo", { choiceIds: ["b", "a"], quantity: 2 }),
    );
    expect(again).toHaveLength(1);
    expect(again[0].quantity).toBe(3);
  });

  it("keeps different choices or a different note on their own lines", () => {
    let lines = withLine([], line("momo", { choiceIds: ["a"] }));
    lines = withLine(lines, line("momo", { choiceIds: ["b"] }));
    lines = withLine(
      lines,
      line("momo", { choiceIds: ["a"], note: "No chilli" }),
    );
    expect(lines).toHaveLength(3);
    expect(cartCount({ v: 1, savedAt: 0, lines })).toBe(3);
  });

  it("adds no more of a dish than one line of it may have", () => {
    const five = withLine([], line("momo", { quantity: 5 }), 6);
    expect(withLine(five, line("momo", { quantity: 5 }), 6)[0]?.quantity).toBe(
      6,
    );
  });

  it("changes a line in place", () => {
    let lines = withLine([], line("momo"));
    lines = withLine(lines, line("soup"));
    const changed = withChangedLine(
      lines,
      lines[0].key,
      line("momo", { quantity: 4 }),
    );
    expect(changed.map((one) => [one.itemId, one.quantity])).toEqual([
      ["momo", 4],
      ["soup", 1],
    ]);
    expect(changed[0].key).toBe(lines[0].key);
  });
});

describe("the cart on the device", () => {
  it("keeps ids, choices, quantities and notes only", () => {
    const { result } = renderHook(() => useCart("loc-1"));
    act(() =>
      result.current.add(line("momo", { choiceIds: ["a"], note: "No chilli" })),
    );
    const saved = JSON.parse(localStorage.getItem(cartKey("loc-1")) ?? "{}");
    expect(Object.keys(saved).sort()).toEqual(["lines", "savedAt", "v"]);
    expect(Object.keys(saved.lines[0]).sort()).toEqual([
      "choiceIds",
      "itemId",
      "key",
      "note",
      "quantity",
    ]);
    expect(result.current.count).toBe(1);
  });

  it("keeps each location's cart apart", () => {
    const one = renderHook(() => useCart("loc-1"));
    const two = renderHook(() => useCart("loc-2"));
    act(() => one.result.current.add(line("momo")));
    expect(one.result.current.count).toBe(1);
    expect(two.result.current.count).toBe(0);
  });

  it("follows a change made in another tab", () => {
    const { result } = renderHook(() => useCart("loc-1"));
    act(() => {
      localStorage.setItem(
        cartKey("loc-1"),
        JSON.stringify({
          v: 1,
          savedAt: 5,
          lines: [{ key: "k", itemId: "momo", choiceIds: [], quantity: 3 }],
        }),
      );
      window.dispatchEvent(new StorageEvent("storage"));
    });
    expect(result.current.count).toBe(3);
  });

  it("changes quantities, removes lines and clears", () => {
    const { result } = renderHook(() => useCart("loc-1"));
    act(() => result.current.add(line("momo")));
    act(() => result.current.add(line("soup")));
    const [momo, soup] = result.current.cart.lines;
    act(() => result.current.setQuantity(momo.key, 5));
    expect(result.current.count).toBe(6);
    act(() => result.current.remove(soup.key));
    expect(result.current.cart.lines).toHaveLength(1);
    act(() => result.current.clear());
    expect(result.current.count).toBe(0);
    expect(localStorage.getItem(cartKey("loc-1"))).toBeNull();
  });

  it("is empty with no location", () => {
    const { result } = renderHook(() => useCart(undefined));
    act(() => result.current.add(line("momo")));
    expect(result.current.count).toBe(0);
  });
});
