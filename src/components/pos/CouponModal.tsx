"use client";

// Okno kuponów klienta przy kasie: wybór kuponu do paragonu (albo zamknięcie bez użycia).
import { Check, Ticket, X } from "lucide-react";
import { Badge, Btn, Modal, cx } from "@/components/ui";
import { couponDescription } from "@/lib/coupons";
import { fmtDateTime } from "@/lib/money";
import type { Coupon, Customer, Product } from "@/lib/types";

export function CouponModal({
  customer,
  coupons,
  products,
  appliedId,
  onPick,
  onClear,
  onClose,
}: {
  customer: Customer;
  coupons: Coupon[];
  products: Product[];
  appliedId: string | null;
  onPick: (c: Coupon) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Ticket className="h-5 w-5 text-amber-500" /> Kupony klienta
        </span>
      }
      subtitle={`${customer.firstName} ${customer.lastName} · karta ${customer.number} · dostępne: ${coupons.length}`}
    >
      <div className="flex flex-col gap-3">
        {coupons.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 p-5 text-center text-sm text-slate-500">
            Ten klient nie ma teraz aktywnych kuponów.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {coupons.map((c) => {
              const applied = appliedId === c.id;
              return (
                <div
                  key={c.id}
                  className={cx(
                    "flex flex-wrap items-center gap-3 rounded-2xl border-2 p-3.5 transition",
                    applied ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white",
                  )}
                >
                  <span className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-2xl", applied ? "bg-amber-400 text-slate-900" : "bg-amber-100 text-amber-700")}>
                    <Ticket className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-slate-900">{c.name}</span>
                      <Badge color={c.source === "auto" ? "blue" : "violet"}>{c.source === "auto" ? "automat" : "ręczny"}</Badge>
                    </div>
                    <div className="text-sm text-slate-600">{couponDescription(c, products)}</div>
                    <div className="text-xs text-slate-500">{c.expiresAt ? `ważny do ${fmtDateTime(c.expiresAt)}` : "bez terminu"}</div>
                  </div>
                  {applied ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-2.5 py-1.5 text-xs font-extrabold text-slate-900">
                        <Check className="h-3.5 w-3.5" /> Naliczony
                      </span>
                      <button
                        type="button"
                        onClick={onClear}
                        className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-500 hover:bg-white hover:text-rose-600"
                        title="Usuń kupon z paragonu"
                        aria-label="Usuń kupon z paragonu"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <Btn type="button" size="sm" variant="amber" className="shrink-0" onClick={() => onPick(c)}>
                      <Ticket className="h-4 w-4" /> Użyj kuponu
                    </Btn>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="rounded-2xl bg-slate-50 p-3 text-xs leading-snug text-slate-500">
          Kupon działa tylko na ten paragon i tylko raz. Po zapłacie zostanie oznaczony jako użyty. Rabat z kuponu łączy się z promocjami
          i rabatami (nigdy nie obniży pozycji poniżej 0 zł). Możesz też zamknąć to okno bez użycia kuponu.
        </div>

        <div className="flex justify-end">
          <Btn type="button" variant="secondary" onClick={onClose}>
            Zamknij bez użycia
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
