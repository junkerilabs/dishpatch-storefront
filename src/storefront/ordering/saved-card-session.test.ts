import { act, renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { expect, test } from "vitest";
import { server } from "@/api/mock-server";
import { useSavedCards } from "./saved-card-session";

test("another person's or another location's form never has the last one's cards", async () => {
  let made = 0;
  server.use(
    http.post("*/api/v1/locations/:id/saved-cards/session", ({ params }) =>
      HttpResponse.json({
        customerSessionClientSecret: `secret-${params.id}-${++made}`,
      }),
    ),
  );
  const drawn: (string | undefined)[] = [];
  const view = renderHook(
    (who: { customer?: string; locationId: string }) => {
      const { form } = useSavedCards({ customer: who.customer, ...who });
      drawn.push(form?.secret);
      return form;
    },
    {
      initialProps: { customer: "c1", locationId: "a" } as {
        customer?: string;
        locationId: string;
      },
    },
  );
  await waitFor(() => expect(view.result.current?.secret).toBe("secret-a-1"));
  const first = view.result.current?.number;

  for (const [next, secret] of [
    [{ customer: "c2", locationId: "a" }, "secret-a-2"],
    [{ customer: "c2", locationId: "b" }, "secret-b-3"],
    [{ locationId: "b" }, undefined],
  ] as const) {
    const old = view.result.current?.secret;
    drawn.length = 0;
    view.rerender(next);
    await waitFor(() => expect(view.result.current?.secret).toBe(secret));
    await act(async () => {});
    expect(drawn.slice(1)).not.toContain(old);
  }
  // Stripe's form takes no other secret once it is made, so it is a new one.
  expect(view.result.current?.number).toBeGreaterThan(first ?? 0);
});
