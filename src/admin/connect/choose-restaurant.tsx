"use client";

import { type FormEvent, useState } from "react";
import { lookUpRestaurant } from "@/api/generated/endpoints/restaurant-lookup-controller/restaurant-lookup-controller";
import { ApiProblem } from "@/api/http";
import { Button } from "@/components/admin/button";
import { Field, Input } from "@/components/admin/field";
import { ProblemNotice } from "@/components/admin/problem-notice";
import { tenantFromHost } from "@/lib/tenant";
import { CardTitle } from "../sign-in-frame";

/** The host in what a person typed or pasted: "momo.example", with or without the rest of an address. */
export function hostIn(typed: string) {
  const text = typed.trim();
  try {
    const { host, hostname, username } = new URL(
      /^https?:\/\//i.test(text) ? text : `https://${text}`,
    );
    return /[a-z0-9]\.[a-z]/i.test(hostname) && !username ? host : undefined;
  } catch {
    return undefined;
  }
}

/**
 * A chat app's request comes to one address for all restaurants (KAN-400),
 * and people sign in on their own restaurant's site. This asks which one,
 * and passes the request on to it as it came. Only an address the backend
 * has as a restaurant's is gone to.
 */
export function ChooseRestaurant() {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string>();
  const [failure, setFailure] = useState<unknown>();

  async function go(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFailure(undefined);
    const host = hostIn(
      String(new FormData(event.currentTarget).get("address")),
    );
    if (!host) return setWrong("Enter the whole address, such as example.com.");
    setWrong(undefined);
    setBusy(true);
    // "demo.localhost:3000" is the restaurant "demo", for local work.
    const local = tenantFromHost(host);
    try {
      await lookUpRestaurant({ address: local ?? host });
      window.location.assign(
        `${local ? "http" : "https"}://${host}/admin/connect${window.location.search}`,
      );
    } catch (error) {
      const code = error instanceof ApiProblem ? error.code : undefined;
      if (code === "TENANT_NOT_FOUND")
        setWrong("No restaurant is at this address. Check it for a mistake.");
      else if (code === "TENANT_SUSPENDED")
        setWrong("This restaurant’s site is paused right now.");
      else setFailure(error);
      setBusy(false);
    }
  }

  return (
    <>
      <CardTitle>Which restaurant?</CardTitle>
      {failure ? (
        <ProblemNotice
          title="The restaurant could not be looked up"
          error={failure}
        />
      ) : null}
      <form
        method="post"
        onSubmit={go}
        noValidate
        aria-label="Which restaurant?"
        className="grid gap-4"
      >
        <Field label="Your restaurant’s website" error={wrong}>
          {(field) => (
            <Input
              {...field}
              name="address"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck={false}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" busy={busy}>
          Continue
        </Button>
      </form>
    </>
  );
}
