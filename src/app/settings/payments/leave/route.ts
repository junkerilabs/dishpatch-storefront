import { leaveForStripe } from "@/admin/payments/stripe-return";

/** An owner leaves their admin for Stripe's pages. */
export const POST = (request: Request) => leaveForStripe(request);
