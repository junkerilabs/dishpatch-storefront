"use client";

import { useState } from "react";
import { useCheckCart } from "@/api/generated/endpoints/cart-controller/cart-controller";
import type {
  ClientConfigResponse,
  LocationSummary,
  OrderResponse,
  PublicMenu,
} from "@/api/generated/model";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";
import { CheckoutForm } from "@/storefront/checkout-form";
import { CardPayment } from "@/storefront/ordering/card-payment";

type Props = {
  config: ClientConfigResponse;
  location: LocationSummary;
  menu: PublicMenu;
};

export function OrderPage({ config, location, menu }: Props) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [order, setOrder] = useState<OrderResponse>();
  const [main, setMain] = useState<HTMLElement | null>(null);
  const cart = useCheckCart();
  const locationId = location.id ?? "";
  const lines = Object.entries(quantities).map(([itemId, quantity]) => ({
    itemId,
    quantity,
  }));

  function add(itemId: string) {
    const next = { ...quantities, [itemId]: (quantities[itemId] ?? 0) + 1 };
    setQuantities(next);
    // The server prices the cart. This page never adds up money.
    cart.mutate({
      locationId,
      data: {
        fulfillment: "PICKUP",
        lines: Object.entries(next).map(([id, quantity]) => ({
          itemId: id,
          quantity,
        })),
      },
    });
  }

  return (
    <main ref={setMain} className="mx-auto grid max-w-3xl gap-6 p-6">
      <h1 className="font-heading font-bold text-3xl">{config.name}</h1>
      {menu.categories?.map((category) => (
        <section key={category.id} className="grid gap-3">
          <h2 className="font-heading font-semibold text-xl">
            {category.name}
          </h2>
          {category.items?.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-4"
            >
              <span>
                {item.name}{" "}
                {formatMoney({ amount: item.price, currency: "USD" })}
              </span>
              <Button
                disabled={!item.available}
                onClick={() => add(item.id ?? "")}
                // The name starts with the words on the button (WCAG 2.5.3).
                aria-label={`${item.available ? "Add" : "Sold out:"} ${item.name}`}
              >
                {item.available ? "Add" : "Sold out"}
              </Button>
            </div>
          ))}
        </section>
      ))}
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>Your order</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {order ? (
            <>
              <p role="status">Order {order.orderNumber} received</p>
              {order.payment === "AWAITING_CARD_PAYMENT" && (
                <CardPayment orderId={order.id} guestToken={order.guestToken} />
              )}
            </>
          ) : (
            <>
              <ul>
                {cart.data?.data.lines?.map((line) => (
                  <li key={line.itemId}>
                    {line.quantity} × {line.itemName}{" "}
                    {line.lineTotal && formatMoney(line.lineTotal)}
                  </li>
                ))}
              </ul>
              <p>
                Subtotal{" "}
                <output>
                  {cart.data?.data.subtotal &&
                    formatMoney(cart.data.data.subtotal)}
                </output>
              </p>
              <CheckoutForm
                locationId={locationId}
                lines={lines}
                popupContainer={main}
                turnstileSiteKey={
                  config.features?.botProtection
                    ? config.publicKeys?.turnstile
                    : undefined
                }
                onPlaced={setOrder}
              />
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
