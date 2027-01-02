import { HttpResponse, http } from "msw";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { everyOrder, everyRow, mostPages } from "./every-page";

test("every open order is read, page after page, and each is there once", async () => {
  const asked: (string | null)[] = [];
  const pages: Record<string, object> = {
    first: { orders: [{ id: "1" }, { id: "2" }], nextCursor: "b" },
    b: { orders: [{ id: "2" }, { id: "3" }], nextCursor: "c" },
    c: { orders: [{ id: "4" }] },
  };
  server.use(
    http.get("*/api/v1/orders", ({ request }) => {
      const cursor = new URL(request.url).searchParams.get("cursor");
      asked.push(cursor);
      return HttpResponse.json(pages[cursor ?? "first"]);
    }),
  );
  const { data } = await everyOrder({ size: 100 }).queryFn({});
  expect(asked).toEqual([null, "b", "c"]);
  expect(data.orders.map(({ id }) => id)).toEqual(["1", "2", "3", "4"]);
  expect(data.nextCursor).toBeUndefined();
});

test("a list without end is not read for ever", async () => {
  let asked = 0;
  server.use(
    http.get("*/api/v1/orders", () =>
      HttpResponse.json({ orders: [{ id: String(++asked) }], nextCursor: "x" }),
    ),
  );
  const { data } = await everyOrder({}).queryFn({});
  expect(asked).toBe(mostPages);
  expect(data.nextCursor).toBe("x");
});

test("a list by page number is one list", async () => {
  const answer = await everyRow(async (page) => ({
    status: 200,
    data: {
      content: [`row ${page}`],
      page: { number: page, size: 1, totalElements: 3, totalPages: 3 },
    },
  }));
  expect(answer.data.content).toEqual(["row 0", "row 1", "row 2"]);
});
