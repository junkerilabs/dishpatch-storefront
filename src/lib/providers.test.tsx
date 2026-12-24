import { useQuery } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";

type Session =
  { status: "signedOut" } | { status: "signedIn"; profile: { id: string } };
let session: Session = { status: "signedOut" };
let notify = () => {};
vi.mock("@/api/session", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useSession: () =>
      useSyncExternalStore(
        (listener) => {
          notify = listener;
          return () => {};
        },
        () => session,
      ),
  };
});

const { Providers } = await import("./providers");

/** Every value this component was ever drawn with, and for whom. */
const drawn: string[] = [];
let mounts = 0;
function Orders() {
  const who = session.status === "signedIn" ? session.profile.id : "guest";
  const { data } = useQuery({
    queryKey: ["orders"],
    queryFn: async () => `orders of ${who}`,
    staleTime: Number.POSITIVE_INFINITY,
  });
  // A state initializer runs once for each time the component is mounted.
  useState(() => {
    mounts += 1;
  });
  if (data) drawn.push(`${who} sees ${data}`);
  return <p>{data}</p>;
}

async function become(next: Session) {
  await act(async () => {
    session = next;
    notify();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

it("never draws one person's data for the next, even with no sign-out between", async () => {
  render(
    <Providers>
      <Orders />
    </Providers>,
  );
  await become({ status: "signedIn", profile: { id: "a" } });
  expect(drawn).toContain("a sees orders of guest");
  // A guest signing in keeps the page they had.
  expect(mounts).toBe(1);

  // Another tab signs in as someone else: no sign-out here.
  await become({ status: "signedIn", profile: { id: "b" } });
  expect(drawn.filter((line) => line.startsWith("b sees"))).toEqual([
    "b sees orders of b",
  ]);
  expect(mounts).toBe(2);

  await become({ status: "signedOut" });
  // Signed out: the page starts again and shows nothing of b's.
  expect(mounts).toBe(3);
  expect(drawn.filter((line) => line.startsWith("guest sees"))).toEqual([
    "guest sees orders of guest",
  ]);
});
