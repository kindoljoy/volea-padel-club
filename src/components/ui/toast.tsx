"use client";
import { useEffect, useState } from "react";

type Toast = { id: number; text: string; tone: "ok" | "err" | "info" };
let push: ((t: Omit<Toast, "id">) => void) | null = null;

export function toast(text: string, tone: Toast["tone"] = "ok") {
  push?.({ text, tone });
}

export function ToastHost() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    push = (t) => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { ...t, id }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4200);
    };
    return () => {
      push = null;
    };
  }, []);
  return (
    <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4">
      {items.map((t) => (
        <div
          key={t.id}
          className={
            "pointer-events-auto max-w-md rounded-2xl px-5 py-3 text-sm font-bold shadow-lg " +
            (t.tone === "err" ? "bg-[#912018] text-white" : t.tone === "info" ? "bg-white text-navy ring-1 ring-line" : "bg-navy text-lime")
          }
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}
