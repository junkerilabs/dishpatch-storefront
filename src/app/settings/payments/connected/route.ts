import { sendBack } from "@/admin/payments/stripe-return";

/** Stripe answers a request to connect an existing account (STRIPE_OAUTH_REDIRECT_URL). */
export const GET = (request: Request) => sendBack(request, "connected");
