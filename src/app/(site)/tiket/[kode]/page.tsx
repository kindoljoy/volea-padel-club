import { Suspense } from "react";
import type { Metadata } from "next";
import { Spinner } from "@/components/ui/primitives";
import { TicketView } from "./ticket-view";

export const metadata: Metadata = { title: "E-tiket" };

export default function TicketPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <TicketView />
    </Suspense>
  );
}
