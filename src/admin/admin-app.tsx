"use client";

import { type FormEvent, useEffect, useState } from "react";
import { ApiProblem } from "@/api/http";
import { restoreSession, signIn, signOut, useSession } from "@/api/session";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { canOpenAdmin } from "./access";
import { OrdersChart } from "./orders-chart";
import { OrdersTable } from "./orders-table";

export function AdminApp() {
  const session = useSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    void restoreSession();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    try {
      await signIn({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
    } catch (thrown) {
      setError(
        thrown instanceof ApiProblem ? thrown.message : "Could not sign in",
      );
    } finally {
      setPending(false);
    }
  }

  async function leave() {
    setError(undefined);
    try {
      await signOut();
    } catch {
      setError("Could not sign out. You are still signed in. Try again.");
    }
  }

  if (session.status === "loading")
    return (
      <main aria-busy="true" className="mx-auto max-w-sm p-6">
        <Skeleton className="h-40" />
      </main>
    );
  if (session.status === "signedIn" && !canOpenAdmin(session.profile))
    return (
      <main className="mx-auto grid max-w-sm gap-4 p-6">
        <h1 className="font-heading font-bold text-3xl">Staff only</h1>
        <p>
          This page is for the restaurant's staff. {session.profile.email} is a
          guest account.
        </p>
        <Button variant="outline" onClick={leave}>
          Sign out
        </Button>
        {error && <p role="alert">{error}</p>}
      </main>
    );
  if (session.status === "signedIn")
    return (
      <main className="mx-auto grid max-w-5xl gap-6 p-6">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="font-heading font-bold text-3xl">Orders</h1>
          <Button variant="outline" onClick={leave}>
            Sign out
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
        <OrdersTable />
        <OrdersChart />
      </main>
    );
  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="font-heading font-bold text-3xl">Sign in</h1>
      {session.ended && (
        <Alert className="mt-6">
          <AlertDescription>
            Your session has ended. Sign in again to carry on where you were.
          </AlertDescription>
        </Alert>
      )}
      <form onSubmit={submit} aria-label="Sign in" className="mt-6 grid gap-4">
        <Field>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="username" />
        </Field>
        <Field data-invalid={error !== undefined}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
          />
          {error && <FieldError>{error}</FieldError>}
        </Field>
        <Button type="submit" disabled={pending}>
          Sign in
        </Button>
      </form>
    </main>
  );
}
