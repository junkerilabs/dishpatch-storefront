"use client";

import { useState } from "react";
import { signOut } from "@/api/session";
import { Button } from "@/components/admin/button";
import { Notice } from "@/components/admin/notice";
import { OrdersChart } from "./orders-chart";
import { OrdersTable } from "./orders-table";

/** The first admin screen, from the stack proof. DS-49 replaces it with the shell. */
export function AdminApp() {
  const [failed, setFailed] = useState(false);
  async function leave() {
    setFailed(false);
    try {
      await signOut();
    } catch {
      setFailed(true);
    }
  }
  return (
    <main id="main" className="mx-auto grid max-w-5xl gap-6 p-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="font-heading text-3xl font-bold">Orders</h1>
        <Button onClick={() => void leave()}>Sign out</Button>
      </div>
      {failed ? (
        <Notice>
          <p>Could not sign out. You are still signed in. Try again.</p>
        </Notice>
      ) : null}
      <OrdersTable />
      <OrdersChart />
    </main>
  );
}
