import { ShoppingBasket } from "lucide-react";
import { cx } from "./ui";

export function Logo({ size = "md", light = false }: { size?: "sm" | "md" | "lg"; light?: boolean }) {
  const box = size === "lg" ? "h-14 w-14 rounded-2xl" : size === "sm" ? "h-9 w-9 rounded-xl" : "h-11 w-11 rounded-2xl";
  const icon = size === "lg" ? "h-8 w-8" : size === "sm" ? "h-5 w-5" : "h-6 w-6";
  const text = size === "lg" ? "text-3xl" : size === "sm" ? "text-lg" : "text-xl";
  return (
    <div className="flex items-center gap-3">
      <div className={cx("grid place-items-center bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-600/25", box)}>
        <ShoppingBasket className={icon} strokeWidth={2.2} />
      </div>
      <span className={cx("font-extrabold tracking-tight", text, light ? "text-white" : "text-slate-900")}>
        Kasa<span className="text-emerald-600">Sklep</span>
      </span>
    </div>
  );
}
