import type { Tone } from "@/components/ui/primitives";
import type { Booking, PaymentStatus } from "./types";

export const BOOKING_STATUS: Record<Booking["status"], { label: string; tone: Tone }> = {
  hold: { label: "Menunggu bayar", tone: "amber" },
  paid: { label: "Lunas", tone: "green" },
  checked_in: { label: "Sudah check-in", tone: "green" },
  expired: { label: "Kedaluwarsa", tone: "gray" },
  cancelled: { label: "Dibatalkan", tone: "red" },
  refunded: { label: "Dikembalikan", tone: "red" },
  no_show: { label: "Tidak hadir", tone: "gray" },
};

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  pending: { label: "Menunggu", tone: "amber" },
  paid: { label: "Lunas", tone: "green" },
  failed: { label: "Gagal", tone: "red" },
  expired: { label: "Kedaluwarsa", tone: "gray" },
  refunded: { label: "Refund", tone: "purple" },
  partial_refund: { label: "Refund sebagian", tone: "purple" },
};
