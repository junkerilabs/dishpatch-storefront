"use client";

import { type FormEvent, useState } from "react";
import {
  csrf,
  useLogin,
} from "@/api/generated/endpoints/sign-in-controller/sign-in-controller";
import { type ApiProblem, setAccessToken } from "@/api/http";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OrdersChart } from "./orders-chart";
import { OrdersTable } from "./orders-table";

export function AdminApp() {
  const [signedIn, setSignedIn] = useState(false);
  const login = useLogin<ApiProblem>();

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await csrf();
    login.mutate(
      {
        data: {
          email: String(form.get("email")),
          password: String(form.get("password")),
        },
      },
      {
        onSuccess: ({ data }) => {
          setAccessToken(data.accessToken);
          setSignedIn(true);
        },
      },
    );
  }

  if (signedIn)
    return (
      <main className="mx-auto grid max-w-5xl gap-6 p-6">
        <h1 className="font-heading font-bold text-3xl">Orders</h1>
        <OrdersTable />
        <OrdersChart />
      </main>
    );
  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="font-heading font-bold text-3xl">Sign in</h1>
      <form onSubmit={signIn} aria-label="Sign in" className="mt-6 grid gap-4">
        <Field>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input id="email" name="email" type="email" autoComplete="username" />
        </Field>
        <Field data-invalid={login.isError}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
          />
          {login.error && <FieldError>{login.error.message}</FieldError>}
        </Field>
        <Button type="submit" disabled={login.isPending}>
          Sign in
        </Button>
      </form>
    </main>
  );
}
