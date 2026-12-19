// Transactional mail. Production: Cloudflare Email Service `send_email` binding
// named EMAIL (domain must be onboarded to Email Sending). Local: server log.
import { CLUB } from "@/lib/config";
import { binding, config } from "./env";

interface EmailBinding {
  send(msg: { to: string; from: { email: string; name: string }; subject: string; text: string; html: string }): Promise<unknown>;
}

async function send(to: string, subject: string, text: string, html: string) {
  if (config.mailMode === "console") {
    console.info(`[mail] to=${to} subject="${subject}"\n${text}`);
    return;
  }
  const email = binding<EmailBinding>("EMAIL");
  if (!email) throw new Error("EMAIL binding is not configured");
  await email.send({ to, from: { email: config.mailFrom, name: CLUB.name }, subject, text, html });
}

export function sendOtpEmail(to: string, code: string) {
  return send(
    to,
    `Kode masuk Volea: ${code}`,
    `Kode masuk kamu: ${code}\nBerlaku 5 menit. Jangan bagikan kode ini ke siapa pun.\n\n${CLUB.name}`,
    `<p>Kode masuk kamu:</p><p style="font-size:28px;font-weight:800;letter-spacing:6px">${code}</p><p>Berlaku 5 menit. Jangan bagikan kode ini ke siapa pun.</p><p>${CLUB.name}</p>`,
  );
}

export function sendPaymentReminder(to: string, bookingCode: string) {
  return send(
    to,
    `Selesaikan pembayaran booking ${bookingCode}`,
    `Booking ${bookingCode} belum dibayar. Selesaikan sebelum waktu hold habis agar slot tidak dilepas.\n\n${CLUB.name}`,
    `<p>Booking <b>${bookingCode}</b> belum dibayar. Selesaikan sebelum waktu hold habis agar slot tidak dilepas.</p><p>${CLUB.name}</p>`,
  );
}
