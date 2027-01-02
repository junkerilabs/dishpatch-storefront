"use client";

import {
  Turnstile,
  type TurnstileInstance,
  type TurnstileProps,
} from "@marsidev/react-turnstile";
import type { Ref } from "react";
import { useSmallCheck } from "@/lib/use-bot-check";

/** Cloudflare's check on a form of its own, in the size that fits the phone. */
export function BotCheck({
  options,
  ...props
}: TurnstileProps & { ref?: Ref<TurnstileInstance | null> }) {
  const size = useSmallCheck() ? "compact" : "normal";
  return <Turnstile {...props} options={{ ...options, size }} />;
}
