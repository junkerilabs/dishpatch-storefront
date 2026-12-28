import type { Metadata } from "next";

export const metadata: Metadata = { title: "Operator access" };

/**
 * Where the console opens the admin for an operator (DS-106). The gate
 * around every admin page does the work: it takes the console's code here
 * and then shows the admin's first screen. The page itself has nothing.
 */
export default function OperatorAccessPage() {
  return null;
}
