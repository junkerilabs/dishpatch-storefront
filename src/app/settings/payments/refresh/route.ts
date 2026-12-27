import { sendBack } from "@/admin/payments/stripe-return";

/** Stripe's set-up link was old or used (STRIPE_ONBOARDING_REFRESH_URL). */
export const GET = (request: Request) => sendBack(request, "refresh");
