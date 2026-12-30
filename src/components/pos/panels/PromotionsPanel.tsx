"use client";

// Zakładka „Promocje” (menedżer i właściciel): promocje na artykuł, na zakupy (próg kwotowy), z kartą lojalnościową.
import { BadgePercent, CreditCard, Lock, Pencil, Plus, Search, ShoppingCart, Tag, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Field, Input, Modal, cx } from "@/components/ui";
import { newId } from "@/lib/ids";
import { fmtDateTime, fmtPln, parsePln } from "@/lib/money";
import { OWNER_ONLY_MESSAGE, canManageAutomation } from "@/lib/permissions";
import { promoDescription, promoExhausted, promoKindShort, promoStatus } from "@/lib/promotions";
import type { Category, Product, Promotion, PromotionDiscountType, PromotionKind, PromotionScope } from "@/lib/types";
import type { PosCtx } from "../ctx";

type KindFilter = "all" | PromotionKind;

interface PromoForm {
  id?: string;
  name: string;
  kind: PromotionKind;
  active: boolean;
  productId: string;
  mode: "always" | "quantity";
  minQty: string;
  extraQty: string;
  threshold: string;
  scope: PromotionScope;
  categoryId: string;
  discountType: PromotionDiscountType;
  value: string;
  expiryMode: "none" | "days" | "date";
  expiryDays: string;
  expiryDate: string;
  usageLimit: string;
}

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function usesText(count: number, limit: number | null): string {
  const n = Math.max(0, Math.floor(count || 0));
  const used = n === 1 ? "użyto 1 raz" : `użyto ${n} razy`;
  return limit && limit > 0 ? `${used} / limit ${limit}` : used;
}

const KIND_ICON: Record<PromotionKind, typeof Tag> = {
  product: Tag,
  cart: ShoppingCart,
  loyalty: CreditCard,
};

const KIND_COLOR: Record<PromotionKind, "amber" | "emerald" | "violet"> = {
  product: "amber",
  cart: "emerald",
  loyalty: "violet",
};

function emptyForm(kind: PromotionKind, categories: Category[]): PromoForm {
  return {
    name: "",
    kind,
    active: true,
    productId: "",
    mode: "always",
    minQty: "2",
    extraQty: "1",
    threshold: "",
    scope: "all",
    categoryId: categories[0]?.id ?? "",
    discountType: "percent",
    value: "",
    expiryMode: "none",
    expiryDays: "7",
    expiryDate: "",
    usageLimit: "",
  };
}

export function PromotionsPanel({ pos }: { pos: PosCtx }) {
  const { backend, store, staff, promotions, setPromotions, products, categories, toast } = pos;
  // Promocje systemowe („Auto”) może edytować, włączać i usuwać tylko właściciel. Menedżer widzi je tylko do podglądu.
  const isOwner = canManageAutomation(staff);
  const [filter, setFilter] = useState<KindFilter>("all");
  const [form, setForm] = useState<PromoForm | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const sortedCats = useMemo(() => [...categories].sort((a, b) => a.order - b.order), [categories]);
  const list = useMemo(
    () => promotions.filter((p) => filter === "all" || p.kind === filter),
    [promotions, filter],
  );

  function openAdd(kind: PromotionKind = "product") {
    setError("");
    setForm(emptyForm(kind, sortedCats));
  }

  function openEdit(p: Promotion) {
    setError("");
    setForm({
      id: p.id,
      name: p.name,
      kind: p.kind,
      active: p.active,
      productId: p.productId ?? "",
      mode: p.mode === "quantity" ? "quantity" : "always",
      minQty: String(p.minQty ?? 1),
      extraQty: String(p.extraQty ?? 1),
      threshold: p.threshold ? fmtPln(p.threshold).replace(" zł", "") : "",
      scope: p.scope ?? "all",
      categoryId: p.categoryId ?? sortedCats[0]?.id ?? "",
      discountType: p.discountType,
      value: p.discountType === "percent" || p.discountType === "next_percent" ? String(p.value) : p.discountType === "next_free" || p.discountType === "next_penny" ? "" : fmtPln(p.value).replace(" zł", ""),
      expiryMode: p.expiresAt ? "date" : "none",
      expiryDays: "7",
      expiryDate: toLocalInput(p.expiresAt),
      usageLimit: p.usageLimit && p.usageLimit > 0 ? String(p.usageLimit) : "",
    });
  }

  function changeKind(kind: PromotionKind) {
    if (!form) return;
    setError("");
    setForm({
      ...form,
      kind,
      scope: "all",
      discountType: "percent",
      value: "",
      mode: "always",
      minQty: "2",
      extraQty: "1",
      threshold: "",
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    if (form.id) {
      const prev = promotions.find((x) => x.id === form.id);
      if (prev?.source === "auto" && !isOwner) {
        setError(OWNER_ONLY_MESSAGE);
        return;
      }
    }
    const name = form.name.trim();
    if (name.length < 2) {
      setError("Podaj nazwę promocji, np. „Pomidory -50% z kartą”.");
      return;
    }

    const allowedTypes: PromotionDiscountType[] =
      form.kind === "product"
        ? ["percent", "amount_per_unit", "bundle_price", "next_free", "next_penny", "next_percent", "next_price", "next_amount"]
        : ["percent", "amount"];
    const discountType = allowedTypes.includes(form.discountType) ? form.discountType : "percent";
    const isNext = form.kind === "product" && discountType.startsWith("next_");

    let value = 0;
    if (isNext && (discountType === "next_free" || discountType === "next_penny")) {
      value = 0;
    } else if (discountType === "percent" || discountType === "next_percent") {
      value = Number(form.value.replace(",", "."));
      if (!Number.isFinite(value) || value <= 0 || value > 100) {
        setError("Procent rabatu musi być liczbą od 1 do 100.");
        return;
      }
    } else {
      const gr = parsePln(form.value);
      if (gr === null || gr <= 0) {
        setError(
          discountType === "amount_per_unit"
            ? "Podaj poprawną kwotę rabatu na sztukę, np. 1,00."
            : discountType === "next_price"
              ? "Podaj poprawną cenę dodatkowej sztuki, np. 1,00."
              : discountType === "next_amount"
                ? "Podaj poprawną kwotę rabatu na dodatkowej sztuce, np. 1,00."
                : "Podaj poprawną kwotę, np. 5,00.",
        );
        return;
      }
      value = gr;
    }

    let expiresAt: string | null = null;
    if (form.expiryMode === "days") {
      const days = Math.floor(Number(form.expiryDays.replace(",", ".")));
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        setError("Liczba dni ważności promocji musi być liczbą całkowitą od 1 do 3650.");
        return;
      }
      expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
    } else if (form.expiryMode === "date") {
      const t = Date.parse(form.expiryDate);
      if (!form.expiryDate || !Number.isFinite(t)) {
        setError("Podaj poprawną datę i godzinę wygaśnięcia promocji.");
        return;
      }
      expiresAt = new Date(t).toISOString();
    }
    let usageLimit: number | null = null;
    if (form.usageLimit.trim() !== "") {
      const lim = Math.floor(Number(form.usageLimit.replace(/\D/g, "")));
      if (!Number.isFinite(lim) || lim < 1 || lim > 1_000_000) {
        setError("Limit użyć musi być liczbą całkowitą od 1 w górę (albo puste pole = bez limitu).");
        return;
      }
      usageLimit = lim;
    }
    const existing = form.id ? promotions.find((x) => x.id === form.id) : null;

    const next: Promotion = {
      id: form.id ?? newId("prm"),
      storeId: store.id,
      name,
      kind: form.kind,
      active: form.active,
      discountType,
      value,
      extraQty: 1,
      source: existing?.source ?? "manual",
      expiresAt,
      usageLimit,
      usageCount: existing?.usageCount ?? 0,
      autoDay: existing?.autoDay ?? null,
    };

    if (form.kind === "product") {
      if (!form.productId) {
        setError("Wybierz produkt, którego dotyczy promocja.");
        return;
      }
      const productPrice = products.find((p) => p.id === form.productId)?.price ?? 0;
      next.productId = form.productId;
      next.categoryId = null;
      next.threshold = 0;
      next.scope = "all";
      if (isNext) {
        const n = Math.floor(Number(form.minQty.replace(",", ".")));
        if (!Number.isFinite(n) || n < 1 || n > 99) {
          setError("Liczba sztuk N (kupowanych w pełnej cenie) musi być liczbą całkowitą od 1 do 99.");
          return;
        }
        const m = Math.floor(Number(form.extraQty.replace(",", ".")));
        if (!Number.isFinite(m) || m < 1 || m > 99) {
          setError("Liczba dodatkowych sztuk M musi być liczbą całkowitą od 1 do 99.");
          return;
        }
        if (discountType === "next_price" && (value < 1 || (productPrice > 0 && value >= productPrice))) {
          setError("Cena dodatkowej sztuki musi być niższa niż zwykła cena produktu (np. 0,01 zł za 1 grosz).");
          return;
        }
        if (discountType === "next_amount" && productPrice > 0 && value > productPrice) {
          setError("Kwota rabatu na dodatkowej sztuce nie może przekroczyć ceny produktu.");
          return;
        }
        next.mode = "quantity";
        next.minQty = n;
        next.extraQty = m;
      } else if (discountType === "bundle_price") {
        const n = Math.floor(Number(form.minQty.replace(",", ".")));
        if (!Number.isFinite(n) || n < 2) {
          setError("Liczba sztuk w zestawie musi być liczbą całkowitą od 2 w górę.");
          return;
        }
        next.mode = "quantity";
        next.minQty = n;
        if (value >= n * productPrice) {
          setError("Cena zestawu musi być niższa niż zwykła cena tych sztuk.");
          return;
        }
      } else {
        next.mode = form.mode;
        if (form.mode === "quantity") {
          const n = Math.floor(Number(form.minQty.replace(",", ".")));
          if (!Number.isFinite(n) || n < 2) {
            setError("Próg ilościowy musi być liczbą całkowitą od 2 w górę.");
            return;
          }
          next.minQty = n;
        } else {
          next.minQty = 1;
        }
      }
    } else if (form.kind === "cart") {
      const threshold = parsePln(form.threshold);
      if (threshold === null || threshold <= 0) {
        setError("Podaj próg zakupów w złotych, np. 50,00.");
        return;
      }
      if ((form.scope === "category" || form.scope === "category_except") && !form.categoryId) {
        setError("Wybierz kategorię dla tej promocji.");
        return;
      }
      next.threshold = threshold;
      next.scope = form.scope;
      next.categoryId = form.scope === "category" || form.scope === "category_except" ? form.categoryId : null;
      next.mode = "always";
      next.minQty = 1;
      next.productId = null;
    } else {
      if (form.scope === "product" && !form.productId) {
        setError("Wybierz produkt dla promocji z kartą.");
        return;
      }
      if (form.scope === "category" && !form.categoryId) {
        setError("Wybierz kategorię dla promocji z kartą.");
        return;
      }
      next.scope = form.scope;
      next.productId = form.scope === "product" ? form.productId : null;
      next.categoryId = form.scope === "category" ? form.categoryId : null;
      next.mode = "always";
      next.minQty = 1;
      next.threshold = 0;
    }

    setSaving(true);
    try {
      await backend.savePromotion(next);
      setPromotions((l) => (l.some((x) => x.id === next.id) ? l.map((x) => (x.id === next.id ? next : x)) : [...l, next]));
      toast(next.active ? (form.id ? "Zapisano promocję." : "Dodano promocję.") : "Zapisano promocję (wyłączona).");
      setForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać promocji.");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(p: Promotion) {
    if (p.source === "auto" && !isOwner) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    if (!p.active && promoExhausted(p)) {
      toast(`Promocja „${p.name}” wykorzystała limit użyć – zwiększ limit w edycji, aby działała dalej.`);
      return;
    }
    const next = { ...p, active: !p.active };
    try {
      await backend.savePromotion(next);
      setPromotions((l) => l.map((x) => (x.id === next.id ? next : x)));
      toast(next.active ? `Promocja „${next.name}” włączona.` : `Promocja „${next.name}” wyłączona.`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Nie udało się zmienić promocji.");
    }
  }

  async function remove(p: Promotion) {
    if (p.source === "auto" && !isOwner) {
      toast(OWNER_ONLY_MESSAGE);
      return;
    }
    if (!confirm(`Usunąć promocję „${p.name}”?`)) return;
    try {
      await backend.deletePromotion(p.id);
      setPromotions((l) => l.filter((x) => x.id !== p.id));
      toast("Promocja usunięta.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Nie udało się usunąć promocji.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900">
            <BadgePercent className="h-6 w-6 text-rose-500" /> Promocje
          </h1>
          <p className="text-sm text-slate-500">
            Promocje naliczają się automatycznie w koszyku. Produkty objęte promocją widać w kategorii <b>Przeceny</b> na kasie.
          </p>
        </div>
        <Btn onClick={() => openAdd("product")}>
          <Plus className="h-5 w-5" /> Dodaj promocję
        </Btn>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
          {(
            [
              { id: "all", label: "Wszystkie" },
              { id: "product", label: "Na artykuł" },
              { id: "cart", label: "Na zakupy" },
              { id: "loyalty", label: "Z kartą" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setFilter(t.id)}
              className={cx(
                "h-10 cursor-pointer rounded-xl px-4 text-sm font-bold transition",
                filter === t.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="rounded-2xl bg-amber-50 px-4 py-2 text-xs leading-snug text-amber-900 ring-1 ring-amber-200/70">
          <b>Zasady łączenia:</b> 1 promocja na artykuł (największa; „kup N + M” liczy pełne grupy po N+M szt.) → promocje z kartą (procenty się sumują, maks. 100%) → próg zakupów (procenty się sumują) → kwoty na końcu → rabaty ręczne.
        </div>
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BadgePercent className="h-10 w-10" />}
            title={promotions.length === 0 ? "Brak promocji" : "Brak promocji w tym filtrze"}
            text="Dodaj pierwszą promocję: na artykuł (np. 3 sztuki -20%, 2+1 gratis albo 3+3 gratis), na zakupy (np. od 50 zł -2 zł) albo z kartą lojalnościową."
          />
        </Card>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {list.map((p) => {
            const Icon = KIND_ICON[p.kind];
            const st = promoStatus(p);
            const usable = st === "active";
            const limit = p.usageLimit && p.usageLimit > 0 ? p.usageLimit : null;
            return (
              <Card key={p.id} className={cx("flex items-start gap-3 p-4 transition", !usable && "opacity-60")}>
                <span className={cx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", p.source === "auto" ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-700")}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="truncate font-bold text-slate-900">{p.name}</div>
                    <Badge color={KIND_COLOR[p.kind]}>{promoKindShort(p.kind)}</Badge>
                    {p.source === "auto" ? <Badge color="blue">Auto</Badge> : null}
                    {st === "active" ? <Badge color="emerald">Włączona</Badge> : null}
                    {st === "off" ? <Badge color="slate">Wyłączona</Badge> : null}
                    {st === "expired" ? <Badge color="rose">Wygasła</Badge> : null}
                    {st === "exhausted" ? <Badge color="amber">Limit użyć</Badge> : null}
                  </div>
                  <div className="mt-0.5 text-sm text-slate-500">{promoDescription(p, products, sortedCats)}</div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                    <span className={cx((st === "exhausted" || (limit !== null && (p.usageCount ?? 0) >= limit)) && "font-semibold text-amber-700")}>
                      {usesText(p.usageCount ?? 0, limit)}
                    </span>
                    <span className={cx(st === "expired" && "font-semibold text-rose-600")}>
                      {p.expiresAt ? `Wygasa: ${fmtDateTime(p.expiresAt)}` : "Bez terminu"}
                    </span>
                    {p.source === "auto" && p.autoDay ? <span>Automat: {p.autoDay}</span> : null}
                  </div>
                </div>
                {p.source === "auto" && !isOwner ? (
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge color="slate">
                      <Lock className="h-3 w-3" /> Podgląd
                    </Badge>
                    <span className="max-w-[120px] text-right text-[10px] leading-tight text-slate-400">promocja systemowa – zmienia tylko właściciel</span>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => void toggle(p)}
                      className={cx(
                        "relative h-7 w-12 cursor-pointer rounded-full transition",
                        p.active ? "bg-emerald-500" : "bg-slate-300",
                      )}
                      title={p.active ? "Wyłącz promocję" : "Włącz promocję"}
                      aria-label={p.active ? "Wyłącz promocję" : "Włącz promocję"}
                      aria-pressed={p.active}
                    >
                      <span className={cx("absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all", p.active ? "left-[22px]" : "left-0.5")} />
                    </button>
                    <button onClick={() => openEdit(p)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-emerald-700" aria-label="Edytuj">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => void remove(p)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Usuń">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Edytuj promocję" : "Nowa promocja"}
        subtitle="Promocja działa od razu na kasie i w kategorii Przeceny."
        size="lg"
      >
        {form ? (
          <form onSubmit={save} className="flex flex-col gap-4">
            {/* Rodzaj promocji */}
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  { id: "product", label: "Na artykuł", hint: "np. 3 szt. -20% lub 2+1 / 3+3 gratis", icon: Tag },
                  { id: "cart", label: "Na zakupy", hint: "np. od 50 zł -2 zł", icon: ShoppingCart },
                  { id: "loyalty", label: "Z kartą", hint: "np. pomidory -50%", icon: CreditCard },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => changeKind(k.id)}
                  className={cx(
                    "flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 text-left transition",
                    form.kind === k.id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 bg-white hover:border-slate-300",
                  )}
                >
                  <k.icon className={cx("h-5 w-5 shrink-0", form.kind === k.id ? "text-emerald-700" : "text-slate-500")} />
                  <span>
                    <span className="block text-sm font-bold text-slate-900">{k.label}</span>
                    <span className="text-xs text-slate-500">{k.hint}</span>
                  </span>
                </button>
              ))}
            </div>

            <Field label="Nazwa promocji (widoczna na kasie i paragonie)">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={
                  form.kind === "product" ? "np. Czekolada 3 szt. -20%" : form.kind === "cart" ? "np. Zakupy od 50 zł -2 zł" : "np. Pomidory -50% z kartą"
                }
                autoFocus
              />
            </Field>

            {/* Pola zależne od rodzaju */}
            {form.kind === "product" ? (
              <>
                <ProductPicker
                  products={products}
                  value={form.productId}
                  onChange={(id) => setForm({ ...form, productId: id })}
                />
                {(() => {
                  const isNext = form.discountType.startsWith("next_");
                  return (
                    <>
                      <Field label="Rodzaj promocji artykułowej">
                        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-4">
                          {(
                            [
                              { id: "percent", label: "Procent", hint: "−20% od ilości" },
                              { id: "amount_per_unit", label: "Kwota/szt.", hint: "−1 zł na sztuce" },
                              { id: "bundle_price", label: "Cena za N", hint: "np. 2 szt. za 5 zł" },
                              { id: "next_free", label: "Kup N + M", hint: "np. 2+1 lub 3+3" },
                            ] as const
                          ).map((t) => {
                            const active = t.id === "next_free" ? isNext : form.discountType === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  if (t.id === "next_free") {
                                    setForm({
                                      ...form,
                                      discountType: "next_free",
                                      mode: "quantity",
                                      minQty: isNext ? form.minQty : "2",
                                      extraQty: isNext ? form.extraQty : "1",
                                      value: "",
                                    });
                                  } else {
                                    setForm({
                                      ...form,
                                      discountType: t.id,
                                      mode: t.id === "bundle_price" ? "quantity" : form.mode,
                                      minQty: t.id === "bundle_price" ? form.minQty : "2",
                                      extraQty: "1",
                                      value: "",
                                    });
                                  }
                                }}
                                className={cx(
                                  "cursor-pointer rounded-lg px-2 py-1.5 text-xs font-bold transition",
                                  active ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:bg-white/60",
                                )}
                              >
                                <span className="block">{t.label}</span>
                                <span className={cx("block text-[10px] font-medium", active ? "text-emerald-600" : "text-slate-400")}>{t.hint}</span>
                              </button>
                            );
                          })}
                        </div>
                      </Field>

                      {isNext ? (
                        <>
                          <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
                            <b>Kup N + M:</b> przy zakupie N+M sztuk dodatkowe M sztuk (najtańszych) jest objęte promocją. Liczą się pełne grupy po N+M sztuk, np. 2+1 gratis
                            przy 5 szt. = 1 grupa (2+1) i 2 szt. w normalnej cenie, a 3+3 przy 7 szt. = 6 szt. w grupie (3+3) i 1 szt. w normalnej cenie. Dla dodatkowych M sztuk działa
                            ten sam rodzaj promocji (gratis, za 1 grosz, procent taniej, za stałą cenę, kwota taniej). Promocja nie działa dla produktów na wagę.
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Ile sztuk w pełnej cenie (N)" hint="Np. 2 = kup 2 szt. w pełnej cenie. Pełna grupa ma N+M sztuk (2+1 = 3 szt.).">
                              <Input
                                inputMode="numeric"
                                value={form.minQty}
                                onChange={(e) => setForm({ ...form, minQty: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                                placeholder="np. 2"
                                className="max-w-[140px] text-center text-lg font-bold"
                              />
                            </Field>
                            <Field label="Ile dodatkowych sztuk (M)" hint="Np. 1 = 2+1 (kolejna sztuka), 2 = 2+2 (dwie kolejne sztuki), 3 = 3+3.">
                              <Input
                                inputMode="numeric"
                                value={form.extraQty}
                                onChange={(e) => setForm({ ...form, extraQty: e.target.value.replace(/\D/g, "").slice(0, 2) })}
                                placeholder="np. 1"
                                className="max-w-[140px] text-center text-lg font-bold"
                              />
                            </Field>
                          </div>
                          <Field label="Promocja dla dodatkowych sztuk (M)">
                            <div className="flex flex-wrap gap-1.5">
                              {(
                                [
                                  { id: "next_free", label: "Gratis" },
                                  { id: "next_penny", label: "Za 1 grosz" },
                                  { id: "next_percent", label: "Procent taniej" },
                                  { id: "next_price", label: "Za stałą cenę" },
                                  { id: "next_amount", label: "Kwota taniej" },
                                ] as const
                              ).map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => setForm({ ...form, discountType: t.id, value: "" })}
                                  className={cx(
                                    "h-10 cursor-pointer rounded-xl border-2 px-3 text-sm font-bold transition",
                                    form.discountType === t.id
                                      ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                                  )}
                                >
                                  {t.label}
                                </button>
                              ))}
                            </div>
                          </Field>
                          {form.discountType === "next_percent" || form.discountType === "next_price" || form.discountType === "next_amount" ? (
                            <Field
                              label={
                                form.discountType === "next_percent"
                                  ? "Rabat na dodatkowych sztukach (%)"
                                  : form.discountType === "next_price"
                                    ? "Cena dodatkowej sztuki (zł za sztukę)"
                                    : "Kwota taniej na dodatkowej sztuce (zł za sztukę)"
                              }
                              hint={
                                form.discountType === "next_price"
                                  ? "Np. 1,00 zł za każdą dodatkową sztukę. Dla ceny 1 grosz wybierz „Za 1 grosz”. Cena musi być niższa niż zwykła cena produktu."
                                  : form.discountType === "next_amount"
                                    ? "Np. 1,00 zł na każdą dodatkową sztukę. Rabat nie może przekroczyć ceny produktu."
                                    : "Np. 50 = każda dodatkowa sztuka 50% taniej."
                              }
                            >
                              <Input
                                inputMode="decimal"
                                value={form.value}
                                onChange={(e) => setForm({ ...form, value: e.target.value.replace(/[^\d.,]/g, "") })}
                                placeholder={form.discountType === "next_percent" ? "np. 50" : "np. 1,00"}
                                className="max-w-[200px]"
                              />
                            </Field>
                          ) : null}
                        </>
                      ) : (
                        <>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label={form.discountType === "percent" ? "Rabat (%)" : form.discountType === "amount_per_unit" ? "Rabat na sztukę (zł)" : `Cena za ${Math.max(1, Number(form.minQty) || 1)} szt. (zł)`}>
                              <Input
                                inputMode="decimal"
                                value={form.value}
                                onChange={(e) => setForm({ ...form, value: e.target.value.replace(/[^\d.,]/g, "") })}
                                placeholder={form.discountType === "percent" ? "np. 20" : form.discountType === "bundle_price" ? "np. 5,00" : "np. 1,00"}
                              />
                            </Field>
                            {form.discountType === "bundle_price" ? (
                              <Field label="Liczba sztuk w zestawie (N)" hint="Cena zestawu obejmuje każdą pełną grupę N sztuk, reszta w normalnej cenie.">
                                <Input
                                  inputMode="numeric"
                                  value={form.minQty}
                                  onChange={(e) => setForm({ ...form, minQty: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                                  placeholder="np. 2"
                                  className="max-w-[140px] text-center text-lg font-bold"
                                />
                              </Field>
                            ) : null}
                          </div>
                          {form.discountType !== "bundle_price" ? (
                            <div className="grid gap-4 sm:grid-cols-2">
                              <Field label="Kiedy działa">
                                <div className="flex rounded-xl bg-slate-100 p-1">
                                  {(
                                    [
                                      { id: "always", label: "Zawsze" },
                                      { id: "quantity", label: "Od ilości sztuk" },
                                    ] as const
                                  ).map((m) => (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() => setForm({ ...form, mode: m.id })}
                                      className={cx(
                                        "h-10 flex-1 cursor-pointer rounded-lg text-sm font-bold transition",
                                        form.mode === m.id ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600",
                                      )}
                                    >
                                      {m.label}
                                    </button>
                                  ))}
                                </div>
                              </Field>
                              {form.mode === "quantity" ? (
                                <Field label="Od ilu sztuk (N)" hint="Np. 3 = przy zakupie 3 sztuk rabat obejmie wszystkie 3.">
                                  <Input
                                    inputMode="numeric"
                                    value={form.minQty}
                                    onChange={(e) => setForm({ ...form, minQty: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                                    placeholder="np. 3"
                                    className="max-w-[140px] text-center text-lg font-bold"
                                  />
                                </Field>
                              ) : null}
                            </div>
                          ) : null}
                        </>
                      )}
                    </>
                  );
                })()}
              </>
            ) : null}

            {form.kind === "cart" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Próg zakupów (zł)" hint="Promocja działa, gdy wartość objętych artykułów osiągnie tę kwotę.">
                    <Input
                      inputMode="decimal"
                      value={form.threshold}
                      onChange={(e) => setForm({ ...form, threshold: e.target.value.replace(/[^\d.,]/g, "") })}
                      placeholder="np. 50,00"
                    />
                  </Field>
                  <Field label="Rabat">
                    <div className="flex rounded-xl bg-slate-100 p-1">
                      {(
                        [
                          { id: "percent", label: "Procent" },
                          { id: "amount", label: "Kwota" },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setForm({ ...form, discountType: t.id, value: "" })}
                          className={cx(
                            "h-10 flex-1 cursor-pointer rounded-lg text-sm font-bold transition",
                            form.discountType === t.id ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600",
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </Field>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={form.discountType === "percent" ? "Rabat (%)" : "Kwota rabatu (zł)"}>
                    <Input
                      inputMode="decimal"
                      value={form.value}
                      onChange={(e) => setForm({ ...form, value: e.target.value.replace(/[^\d.,]/g, "") })}
                      placeholder={form.discountType === "percent" ? "np. 5" : "np. 2,00"}
                    />
                  </Field>
                  <Field label="Zakres">
                    <div className="flex flex-col gap-1.5">
                      {(
                        [
                          { id: "all", label: "Wszystkie artykuły" },
                          { id: "category", label: "Tylko wybrana kategoria" },
                          { id: "category_except", label: "Wszystkie oprócz wybranej kategorii" },
                        ] as const
                      ).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setForm({ ...form, scope: s.id })}
                          className={cx(
                            "h-10 cursor-pointer rounded-xl border-2 px-3 text-left text-sm font-bold transition",
                            form.scope === s.id ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-600 hover:bg-slate-50",
                          )}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </Field>
                </div>
                {form.scope === "category" || form.scope === "category_except" ? (
                  <CategorySelect categories={sortedCats} value={form.categoryId} onChange={(id) => setForm({ ...form, categoryId: id })} />
                ) : null}
              </>
            ) : null}

            {form.kind === "loyalty" ? (
              <>
                <div className="rounded-2xl bg-violet-50 p-4 text-sm text-violet-900">
                  Promocja z kartą działa zawsze, gdy karta klienta jest zeskanowana lub wybrana — niezależnie od ilości i kwoty zakupów.
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      { id: "all", label: "Cały koszyk" },
                      { id: "product", label: "Wybrany produkt" },
                      { id: "category", label: "Wybrana kategoria" },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setForm({ ...form, scope: s.id })}
                      className={cx(
                        "h-11 cursor-pointer rounded-xl border-2 px-3 text-sm font-bold transition",
                        form.scope === s.id ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50",
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                {form.scope === "product" ? (
                  <ProductPicker products={products} value={form.productId} onChange={(id) => setForm({ ...form, productId: id })} />
                ) : null}
                {form.scope === "category" ? (
                  <CategorySelect categories={sortedCats} value={form.categoryId} onChange={(id) => setForm({ ...form, categoryId: id })} />
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Rabat">
                    <div className="flex rounded-xl bg-slate-100 p-1">
                      {(
                        [
                          { id: "percent", label: "Procent" },
                          { id: "amount", label: "Kwota" },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setForm({ ...form, discountType: t.id, value: "" })}
                          className={cx(
                            "h-10 flex-1 cursor-pointer rounded-lg text-sm font-bold transition",
                            form.discountType === t.id ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600",
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </Field>
                  <Field label={form.discountType === "percent" ? "Rabat (%)" : "Kwota rabatu (zł)"} hint={form.discountType === "amount" ? "Kwota od wartości objętych artykułów." : undefined}>
                    <Input
                      inputMode="decimal"
                      value={form.value}
                      onChange={(e) => setForm({ ...form, value: e.target.value.replace(/[^\d.,]/g, "") })}
                      placeholder={form.discountType === "percent" ? "np. 50" : "np. 5,00"}
                    />
                  </Field>
                </div>
              </>
            ) : null}

            {/* Czas wygasania i limit użyć */}
            <div className="grid gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 text-sm font-semibold text-slate-700">Wygasa</div>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
                  {(
                    [
                      { id: "none", label: "Bez terminu" },
                      { id: "days", label: "Po X dniach" },
                      { id: "date", label: "Data i godzina" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setForm({ ...form, expiryMode: t.id, expiryDate: t.id === "date" && !form.expiryDate ? toLocalInput(new Date(Date.now() + 7 * 86_400_000).toISOString()) : form.expiryDate })}
                      className={cx(
                        "h-9 cursor-pointer rounded-lg px-1.5 text-xs font-bold transition",
                        form.expiryMode === t.id ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:bg-white/60",
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                {form.expiryMode === "days" ? (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-sm text-slate-600">za</span>
                    <Input
                      inputMode="numeric"
                      value={form.expiryDays}
                      onChange={(e) => setForm({ ...form, expiryDays: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                      placeholder="np. 2"
                      className="h-10 w-24 text-center font-bold"
                    />
                    <span className="text-sm text-slate-600">dni od teraz</span>
                  </div>
                ) : null}
                {form.expiryMode === "date" ? (
                  <Input
                    type="datetime-local"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="mt-2 h-10 font-semibold"
                  />
                ) : null}
                <p className="mt-1.5 text-xs text-slate-500">
                  {form.expiryMode === "none"
                    ? "Promocja działa bez terminu, dopóki jej nie wyłączysz."
                    : form.expiryMode === "days"
                      ? "Liczba dni liczona od teraz. Po tym czasie promocja sama przestaje działać."
                      : "Po tej dacie i godzinie promocja sama przestaje działać (możesz też ustawić od razu)."}
                </p>
              </div>
              <div>
                <div className="mb-1.5 text-sm font-semibold text-slate-700">Limit użyć</div>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-slate-600">po</span>
                  <Input
                    inputMode="numeric"
                    value={form.usageLimit}
                    onChange={(e) => setForm({ ...form, usageLimit: e.target.value.replace(/\D/g, "").slice(0, 7) })}
                    placeholder="bez limitu"
                    className="h-10 w-32 text-center font-bold"
                  />
                  <span className="text-sm text-slate-600">razach</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  Użycie = zapłacony paragon, na którym promocja naliczyła rabat. Puste pole = bez limitu.
                  {form.id ? ` Dotąd użyto ${promotions.find((x) => x.id === form.id)?.usageCount ?? 0} razy.` : ""}
                </p>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700">
              <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
              Promocja włączona (od razu działa na kasie)
            </label>

            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="flex justify-end gap-2">
              <Btn type="button" variant="secondary" onClick={() => setForm(null)}>
                Anuluj
              </Btn>
              <Btn type="submit" disabled={saving}>
                {form.id ? "Zapisz zmiany" : "Dodaj promocję"}
              </Btn>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}

/* ------------------------------ wybór produktu / kategorii ------------------------------ */

function ProductPicker({ products, value, onChange }: { products: Product[]; value: string; onChange: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const selected = products.find((p) => p.id === value) ?? null;
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const arr = q
      ? products.filter((p) => p.name.toLowerCase().includes(q) || (p.barcode && p.barcode.includes(q)))
      : products;
    return arr.slice(0, 40);
  }, [products, query]);

  return (
    <div>
      <div className="mb-1.5 text-sm font-semibold text-slate-700">Produkt</div>
      {selected ? (
        <div className="mb-2 flex items-center gap-3 rounded-2xl bg-emerald-50 p-3">
          <img src={selected.image} alt="" className="h-11 w-11 rounded-xl bg-white object-cover" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-slate-900">{selected.name}</div>
            <div className="text-xs text-slate-500">{fmtPln(selected.price)}</div>
          </div>
          <button type="button" onClick={() => onChange("")} className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-white" aria-label="Wyczyść produkt">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj produktu po nazwie lub kodzie…" className="pl-10" />
      </div>
      <div className="mt-2 max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
        {results.length === 0 ? <div className="p-4 text-center text-sm text-slate-500">Brak produktów.</div> : null}
        {results.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onChange(p.id)}
            className={cx(
              "flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition hover:bg-emerald-50",
              p.id === value && "bg-emerald-50",
            )}
          >
            <img src={p.image} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-slate-100 object-cover" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-800">{p.name}</span>
              <span className="text-xs text-slate-500">{fmtPln(p.price)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CategorySelect({ categories, value, onChange }: { categories: Category[]; value: string; onChange: (id: string) => void }) {
  return (
    <Field label="Kategoria">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
      >
        {categories.length === 0 ? <option value="">Brak kategorii</option> : null}
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.emoji} {c.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
