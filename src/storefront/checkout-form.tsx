"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Turnstile } from "@marsidev/react-turnstile";
import { useRef, useState } from "react";
import { Controller, type FieldPath, useForm } from "react-hook-form";
import { z } from "zod";
import { usePlaceOrder } from "@/api/generated/endpoints/checkout-controller/checkout-controller";
import type { OrderLineRequest, OrderResponse } from "@/api/generated/model";
import { PlaceOrderBody } from "@/api/generated/zod/checkout-controller/checkout-controller.zod";
import type { ApiProblem } from "@/api/http";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

// The contract's own rules, plus messages for the blanks it lets through.
const checkoutSchema = PlaceOrderBody.pick({
  paymentMethod: true,
  specialInstructions: true,
}).extend({
  guest: PlaceOrderBody.shape.guest.unwrap().extend({
    name: z.string().trim().min(1, "Enter your name"),
    email: z.email("Enter an email address"),
    phone: z.string().trim().min(1, "Enter a phone number"),
  }),
});
type Checkout = z.infer<typeof checkoutSchema>;

const paymentMethods = [
  { value: "ONLINE", label: "Card online" },
  { value: "CASH_ON_PICKUP", label: "Pay at pickup" },
];
const guestFields = [
  { name: "guest.name", label: "Name", autoComplete: "name" },
  { name: "guest.email", label: "Email", autoComplete: "email" },
  { name: "guest.phone", label: "Phone", autoComplete: "tel" },
] as const;

type Props = {
  locationId: string;
  lines: OrderLineRequest[];
  turnstileSiteKey?: string;
  /** Where popups render: inside a landmark, outside anything that clips. */
  popupContainer?: HTMLElement | null;
  onPlaced: (order: OrderResponse) => void;
};

export function CheckoutForm({
  locationId,
  lines,
  turnstileSiteKey,
  popupContainer,
  onPlaced,
}: Props) {
  const form = useForm<Checkout>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      guest: { name: "", email: "", phone: "" },
      paymentMethod: "CASH_ON_PICKUP",
      specialInstructions: "",
    },
  });
  const placeOrder = usePlaceOrder<ApiProblem>();
  const [botToken, setBotToken] = useState<string>();
  // One key per attempt: the same body is retried under the same key.
  const attempt = useRef<{ body: string; key: string }>(undefined);

  const submit = form.handleSubmit((values) => {
    const data = { ...values, fulfillment: "PICKUP" as const, lines };
    const body = JSON.stringify(data);
    if (attempt.current?.body !== body)
      attempt.current = { body, key: crypto.randomUUID() };
    placeOrder.mutate(
      {
        locationId,
        data,
        headers: {
          "Idempotency-Key": attempt.current.key,
          ...(botToken && { "X-Turnstile-Token": botToken }),
        },
      },
      {
        onSuccess: (response) => onPlaced(response.data),
        onError: ({ errors }) => {
          for (const { field, message } of errors)
            form.setError(field as FieldPath<Checkout>, { message });
        },
      },
    );
  });

  return (
    <form onSubmit={submit} noValidate aria-label="Checkout">
      <FieldGroup>
        {guestFields.map(({ name, label, autoComplete }) => (
          <Controller
            key={name}
            name={name}
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor={name}>{label}</FieldLabel>
                <Input
                  {...field}
                  id={name}
                  autoComplete={autoComplete}
                  aria-invalid={fieldState.invalid}
                  aria-describedby={`${name}-error`}
                />
                <FieldError
                  id={`${name}-error`}
                  errors={fieldState.error && [fieldState.error]}
                />
              </Field>
            )}
          />
        ))}
        <Controller
          name="paymentMethod"
          control={form.control}
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="paymentMethod">Payment</FieldLabel>
              <Select
                items={paymentMethods}
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
              >
                <SelectTrigger id="paymentMethod" onBlur={field.onBlur}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent container={popupContainer}>
                  {paymentMethods.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />
        <Field>
          <FieldLabel htmlFor="note">Note for the kitchen</FieldLabel>
          <Textarea id="note" {...form.register("specialInstructions")} />
        </Field>
        {turnstileSiteKey && (
          <Turnstile siteKey={turnstileSiteKey} onSuccess={setBotToken} />
        )}
        {placeOrder.error && placeOrder.error.errors.length === 0 && (
          <Alert variant="destructive">
            <AlertDescription>
              {placeOrder.error.message} (reference {placeOrder.error.requestId}
              )
            </AlertDescription>
          </Alert>
        )}
        <Button
          type="submit"
          disabled={placeOrder.isPending || lines.length === 0}
        >
          Place order
        </Button>
      </FieldGroup>
    </form>
  );
}
