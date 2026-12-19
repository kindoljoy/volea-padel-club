import { Suspense } from "react";
import type { Metadata } from "next";
import { Spinner } from "@/components/ui/primitives";
import { CheckoutView } from "./checkout-view";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <CheckoutView />
    </Suspense>
  );
}
