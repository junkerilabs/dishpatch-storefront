import { ChooseRestaurant } from "@/admin/connect/choose-restaurant";
import { SignInFrame } from "@/admin/sign-in-frame";

/**
 * The backend's PROGRAM_APPROVAL_PAGE, on the address all restaurants share.
 * `src/proxy.ts` lets it answer there alone, and sends a restaurant's own
 * /connect to its admin.
 */
export default function ConnectPage() {
  return (
    <SignInFrame>
      <ChooseRestaurant />
    </SignInFrame>
  );
}
