"use client";
import { QRCodeSVG } from "qrcode.react";

/**
 * Check-in QR payload: booking code + signature. In production the signature is
 * an HMAC from the server; here it is a stand-in so the format is fixed early.
 */
export function signedPayload(code: string) {
  let h = 2166136261;
  for (const ch of code + "volea-demo-secret") h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `${code}|${(h >>> 0).toString(36).toUpperCase()}`;
}

export function Qr({ value, size = 170, label }: { value: string; size?: number; label: string }) {
  return (
    <div role="img" aria-label={label} className="rounded-xl bg-white p-2.5 ring-1 ring-taken">
      <QRCodeSVG value={value} size={size} fgColor="#0B1B33" bgColor="#FFFFFF" level="M" />
    </div>
  );
}
