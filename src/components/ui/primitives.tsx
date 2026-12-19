import { cx } from "@/lib/format";

export function Logo({ size = 28, className = "", admin = false }: { size?: number; className?: string; admin?: boolean }) {
  return (
    <span className={cx("flex items-center gap-2.5 text-[22px] font-black italic tracking-tight", className)}>
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 30 30">
        <circle cx="15" cy="15" r="13" fill="#D4F53C" />
        <path d="M5 10c6 3 14 3 20 0M5 20c6-3 14-3 20 0" fill="none" stroke="#0B1B33" strokeWidth="2" />
      </svg>
      VOLEA
      {admin && <span className="rounded-md bg-court px-2 py-0.5 text-[11px] font-extrabold not-italic">ADMIN</span>}
    </span>
  );
}

const btnBase = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 font-extrabold transition-colors disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer";
export const btn = {
  lime: cx(btnBase, "bg-lime text-navy hover:bg-[#c6e92a]"),
  navy: cx(btnBase, "bg-navy text-lime hover:bg-navy-2"),
  outline: cx(btnBase, "border-[1.5px] border-navy bg-white font-bold text-navy hover:bg-admin-bg"),
  ghostDark: cx(btnBase, "border-[1.5px] border-navy-mute bg-transparent font-bold text-cream hover:bg-navy-2"),
  danger: cx(btnBase, "bg-[#FDA29B] text-navy hover:bg-[#fb8b82]"),
  quiet: cx(btnBase, "border-[1.5px] border-line bg-white font-bold text-navy hover:bg-admin-bg"),
};

export type Tone = "green" | "blue" | "amber" | "red" | "gray" | "purple";
const tones: Record<Tone, string> = {
  green: "bg-[#DCFCE7] text-[#14532D]",
  blue: "bg-[#DBE5FF] text-[#1E3A8A]",
  amber: "bg-[#FEF3C7] text-[#78350F]",
  red: "bg-[#FEE4E2] text-[#912018]",
  gray: "bg-[#E7EBF0] text-[#334155]",
  purple: "bg-[#EDE9FE] text-[#4C1D95]",
};

export function Badge({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return <span className={cx("inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold", tones[tone])}>{children}</span>;
}

export function Field({
  label,
  id,
  hint,
  children,
}: {
  label: string;
  id: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[13px] text-ink-2">{hint}</p>}
    </div>
  );
}

export const inputCls =
  "w-full min-h-12 rounded-xl border-[1.5px] border-line-2 bg-white px-3.5 text-[15px] font-medium text-navy placeholder:text-[#7A8597] focus:border-navy";

export function Spinner({ label = "Memuat…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 p-10 text-sm font-bold text-ink-2">
      <span className="size-5 animate-spin rounded-full border-2 border-line-2 border-t-navy" aria-hidden="true" />
      {label}
    </div>
  );
}
