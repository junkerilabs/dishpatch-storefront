import { sendBack } from "@/admin/payments/stripe-return";

/** Stripe's set-up sends the owner back here (STRIPE_ONBOARDING_RETURN_URL). */
export const GET = (request: Request) => sendBack(request, "return");
