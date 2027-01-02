import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Providers } from "@/lib/providers";
import { keepLinkForReturn } from "@/storefront/ordering/order-attempt";
import { TrackOrder } from "./track-order";

const replace = vi.fn();
let query = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/orders/lookup",
  useSearchParams: () => new URLSearchParams(query),
}));
vi.mock("@/api/session", () => ({
  useSession: () => ({ status: "signedOut" }),
}));

afterEach(() => {
  sessionStorage.clear();
  replace.mockClear();
});
const show = () =>
  render(
    <Providers>
      <TrackOrder location={undefined} />
    </Providers>,
  );

test("whoever comes back from their bank is at their order again, once", async () => {
  keepLinkForReturn("link-1");
  query = "payment_intent=pi_1&redirect_status=succeeded";
  show().unmount();
  await waitFor(() =>
    expect(replace).toHaveBeenCalledWith("/orders/lookup?token=link-1"),
  );
  replace.mockClear();
  show();
  expect(screen.getByRole("button", { name: "Find my order" })).toBeVisible();
  expect(replace).not.toHaveBeenCalled();
});

test("nobody is sent to the order from any other visit", () => {
  keepLinkForReturn("link-1");
  query = "";
  show();
  expect(screen.getByRole("button", { name: "Find my order" })).toBeVisible();
  expect(replace).not.toHaveBeenCalled();
});
