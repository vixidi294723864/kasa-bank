"use client";

// Panel produktów (menedżer, właściciel): lista, dodawanie, edycja, usuwanie, kategorie i rabaty sklepu.
import { ArrowDown, ArrowUp, Camera, ImagePlus, Pencil, Plus, Search, Tag, Trash2, X } from "lucide-react";
import { CameraModal } from "@/components/CameraModal";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Btn, Card, EmptyState, Field, Input, Modal, cx } from "@/components/ui";
import { newId } from "@/lib/ids";
import { fmtPln, parsePln } from "@/lib/money";
import { VAT_RATES, VAT_LABEL, type Category, type Discount, type Product, type VatRate } from "@/lib/types";
import type { PosCtx } from "../ctx";

const PAGE = 40;
const PLACEHOLDER = "/images/placeholder.svg";

type SubTab = "produkty" | "kategorie" | "rabaty";

interface ProductForm {
  id?: string;
  name: string;
  price: string;
  vat: VatRate;
  categoryId: string;
  byWeight: boolean;
  barcode: string;
  image: string;
}

function emptyProductForm(categoryId: string): ProductForm {
  return { name: "", price: "", vat: 23, categoryId, byWeight: false, barcode: "", image: PLACEHOLDER };
}

/** Zmniejsza wybrane zdjęcie do 200x200 i zwraca jako WebP data URL. */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Nie udało się odczytać zdjęcia."));
      el.src = url;
    });
    const size = 200;
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("Brak obsługi canvas.");
    g.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/webp", 0.78);
  } finally {
    URL.revokeObjectURL(url);
  }
}

type ProductPanelContext = Pick<PosCtx,"store"|"products"|"setProducts"|"categories"|"setCategories"|"discounts"|"setDiscounts"|"toast"> & {
  staff: Pick<PosCtx["staff"],"role">;
  backend:Pick<PosCtx["backend"],"saveProduct"|"deleteProduct"|"saveCategory"|"saveCategories"|"deleteCategory"|"saveDiscount"|"deleteDiscount">;
};
export function ProductsPanel({ pos }: { pos: ProductPanelContext }) {
  const { backend, store, products, setProducts, categories, setCategories, discounts, setDiscounts, staff, toast } = pos;
  const isOwner = staff.role === "owner";
  const [sub, setSub] = useState<SubTab>("produkty");

  const sortedCats = useMemo(() => [...categories].sort((a, b) => a.order - b.order), [categories]);
  const catName = (id: string) => sortedCats.find((c) => c.id === id)?.name ?? "—";

  /* ---------- produkty ---------- */
  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const [form, setForm] = useState<ProductForm | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (catFilter !== "all" && p.categoryId !== catFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.barcode ?? "").includes(q);
    });
  }, [products, query, catFilter]);

  useEffect(() => {
    setLimit(PAGE);
  }, [query, catFilter]);

  function openAdd() {
    setError("");
    setForm(emptyProductForm(catFilter !== "all" ? catFilter : sortedCats[0]?.id ?? ""));
  }
  function openEdit(p: Product) {
    setError("");
    setForm({
      id: p.id,
      name: p.name,
      price: fmtPln(p.price).replace(" zł", ""),
      vat: p.vat,
      categoryId: p.categoryId,
      byWeight: p.byWeight,
      barcode: p.barcode ?? "",
      image: p.image,
    });
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setError("");
    const name = form.name.trim();
    if (name.length < 2) {
      setError("Podaj nazwę produktu.");
      return;
    }
    const price = parsePln(form.price);
    if (price === null || price <= 0) {
      setError("Podaj poprawną cenę, np. 4,99.");
      return;
    }
    if (!form.categoryId) {
      setError("Wybierz kategorię.");
      return;
    }
    const barcode = form.barcode.replace(/\s/g, "") || null;
    if (barcode && products.some((p) => p.barcode === barcode && p.id !== form.id)) {
      setError("Inny produkt ma już taki kod kreskowy.");
      return;
    }
    setSaving(true);
    try {
      if (form.id) {
        const prev = products.find((p) => p.id === form.id);
        if (!prev) return;
        const next: Product = {
          ...prev,
          name,
          price,
          vat: form.vat,
          categoryId: form.categoryId,
          byWeight: form.byWeight,
          unit: form.byWeight ? "kg" : "szt",
          barcode,
          image: form.image || PLACEHOLDER,
        };
        await backend.saveProduct(next);
        setProducts((l) => l.map((p) => (p.id === next.id ? next : p)));
        toast("Zapisano produkt.");
      } else {
        const created: Product = {
          id: newId("prd"),
          storeId: store.id,
          name,
          price,
          vat: form.vat,
          categoryId: form.categoryId,
          byWeight: form.byWeight,
          unit: form.byWeight ? "kg" : "szt",
          barcode,
          image: form.image || PLACEHOLDER,
        };
        await backend.saveProduct(created);
        setProducts((l) => [...l, created]);
        toast("Dodano produkt.");
      }
      setForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się zapisać produktu.");
    } finally {
      setSaving(false);
    }
  }

  async function removeProduct(p: Product) {
    if (!confirm(`Usunąć produkt „${p.name}”? Historia paragonów zostanie bez zmian.`)) return;
    try {
      await backend.deleteProduct(p.id);
      setProducts((l) => l.filter((x) => x.id !== p.id));
      toast("Produkt usunięty.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Nie udało się usunąć produktu.");
    }
  }

  async function onImageFile(file: File | null) {
    if (!file || !form) return;
    try {
      const dataUrl = await shrinkImage(file);
      setForm({ ...form, image: dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nie udało się przetworzyć zdjęcia.");
    }
  }

  /* ---------- kategorie ---------- */
  const [catForm, setCatForm] = useState<{ id?: string; name: string; emoji: string } | null>(null);
  const [catError, setCatError] = useState("");

  async function saveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catForm) return;
    setCatError("");
    const name = catForm.name.trim();
    if (name.length < 2) {
      setCatError("Podaj nazwę kategorii.");
      return;
    }
    if (sortedCats.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== catForm.id)) {
      setCatError("Kategoria o takiej nazwie już istnieje.");
      return;
    }
    const emoji = (catForm.emoji || "🛒").trim().slice(0, 4);
    if (catForm.id) {
      const prev = categories.find((c) => c.id === catForm.id);
      if (!prev) return;
      const next = { ...prev, name, emoji };
      await backend.saveCategory(next);
      setCategories((l) => l.map((c) => (c.id === next.id ? next : c)));
      toast("Zapisano kategorię.");
    } else {
      const created: Category = { id: newId("cat"), storeId: store.id, name, emoji, color: "#e2e8f0", order: sortedCats.length };
      await backend.saveCategory(created);
      setCategories((l) => [...l, created]);
      toast("Dodano kategorię.");
    }
    setCatForm(null);
  }

  async function moveCategory(c: Category, dir: -1 | 1) {
    const idx = sortedCats.findIndex((x) => x.id === c.id);
    const swapWith = sortedCats[idx + dir];
    if (!swapWith) return;
    const a = { ...c, order: swapWith.order };
    const b = { ...swapWith, order: c.order };
    await backend.saveCategories([a, b]);
    setCategories((l) => l.map((x) => (x.id === a.id ? a : x.id === b.id ? b : x)));
  }

  async function removeCategory(c: Category) {
    const count = products.filter((p) => p.categoryId === c.id).length;
    if (count > 0) {
      alert(`Nie można usunąć kategorii „${c.name}”: jest w niej ${count} produktów. Najpierw przenieś je do innej kategorii.`);
      return;
    }
    if (!confirm(`Usunąć kategorię „${c.name}”?`)) return;
    await backend.deleteCategory(c.id);
    setCategories((l) => l.filter((x) => x.id !== c.id));
    toast("Kategoria usunięta.");
  }

  /* ---------- rabaty ---------- */
  const [discForm, setDiscForm] = useState<{ id?: string; name: string; type: "percent" | "amount"; value: string } | null>(null);
  const [discError, setDiscError] = useState("");

  function openDiscAdd() {
    setDiscError("");
    setDiscForm({ name: "", type: "percent", value: "" });
  }
  function openDiscEdit(d: Discount) {
    setDiscError("");
    setDiscForm({ id: d.id, name: d.name, type: d.type, value: d.type === "percent" ? String(d.value) : fmtPln(d.value).replace(" zł", "") });
  }

  async function saveDiscount(e: React.FormEvent) {
    e.preventDefault();
    if (!discForm) return;
    setDiscError("");
    const name = discForm.name.trim();
    if (name.length < 2) {
      setDiscError("Podaj nazwę rabatu, np. „Karta lojalnościowa -10%”.");
      return;
    }
    let value: number;
    if (discForm.type === "percent") {
      value = Number(discForm.value.replace(",", "."));
      if (!Number.isFinite(value) || value <= 0 || value > 100) {
        setDiscError("Procent rabatu musi być liczbą od 1 do 100.");
        return;
      }
    } else {
      const gr = parsePln(discForm.value);
      if (gr === null || gr <= 0) {
        setDiscError("Podaj kwotę rabatu, np. 2,00.");
        return;
      }
      value = gr;
    }
    if (discForm.id) {
      const prev = discounts.find((d) => d.id === discForm.id);
      if (!prev) return;
      const next: Discount = { ...prev, name, type: discForm.type, value };
      await backend.saveDiscount(next);
      setDiscounts((l) => l.map((d) => (d.id === next.id ? next : d)));
      toast("Zapisano rabat.");
    } else {
      const created: Discount = { id: newId("dsc"), storeId: store.id, name, type: discForm.type, value };
      await backend.saveDiscount(created);
      setDiscounts((l) => [...l, created]);
      toast("Dodano rabat do kategorii „Rabaty”.");
    }
    setDiscForm(null);
  }

  async function removeDiscount(d: Discount) {
    if (!confirm(`Usunąć rabat „${d.name}”?`)) return;
    await backend.deleteDiscount(d.id);
    setDiscounts((l) => l.filter((x) => x.id !== d.id));
    toast("Rabat usunięty.");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Produkty i kategorie</h1>
          <p className="text-sm text-slate-500">
            {products.length} produktów w {sortedCats.length} kategoriach. Zmiany od razu widać na kasie.
          </p>
        </div>
        <div className="flex rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-200/70">
          {(
            [
              { id: "produkty", label: "Produkty" },
              { id: "kategorie", label: "Kategorie" },
              { id: "rabaty", label: "Rabaty" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSub(t.id)}
              className={cx(
                "h-10 cursor-pointer rounded-xl px-4 text-sm font-bold transition",
                sub === t.id ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {sub === "produkty" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj po nazwie lub kodzie kreskowym" className="pl-10" />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="h-12 rounded-xl border border-slate-300 bg-white px-3 text-[15px] font-semibold text-slate-700 outline-none focus:border-emerald-500"
            >
              <option value="all">Wszystkie kategorie</option>
              {sortedCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
            <Btn onClick={openAdd}>
              <Plus className="h-5 w-5" /> Dodaj produkt
            </Btn>
          </div>

          {filtered.length === 0 ? (
            <Card>
              <EmptyState icon={<Search className="h-10 w-10" />} title="Brak produktów" text="Zmień filtr albo dodaj nowy produkt." />
            </Card>
          ) : (
            <>
              <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/70">
                <ul className="divide-y divide-slate-100">
                  {filtered.slice(0, limit).map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                      <img src={p.image} alt="" className="h-12 w-12 shrink-0 rounded-xl bg-slate-100 object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-bold text-slate-900">{p.name}</div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                          <span>{catName(p.categoryId)}</span>
                          <span>· VAT {VAT_LABEL[String(p.vat)]}</span>
                          {p.byWeight ? <Badge color="amber">na wagę</Badge> : null}
                          {p.barcode ? <span className="font-mono">{p.barcode}</span> : <span className="text-slate-400">bez kodu</span>}
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-[15px] font-extrabold tabular-nums text-slate-900">
                        {fmtPln(p.price)}
                        {p.byWeight ? <span className="block text-[11px] font-semibold text-slate-400">/ kg</span> : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button onClick={() => openEdit(p)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700" aria-label="Edytuj">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => removeProduct(p)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" aria-label="Usuń">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              {filtered.length > limit ? (
                <div className="flex justify-center">
                  <Btn variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>
                    Pokaż więcej ({filtered.length - limit})
                  </Btn>
                </div>
              ) : null}
            </>
          )}

          {/* Formularz produktu */}
          <Modal open={form !== null} onClose={() => (!saving ? setForm(null) : undefined)} title={form?.id ? "Edytuj produkt" : "Nowy produkt"} size="lg">
            {form ? (
              <form onSubmit={saveProduct} className="flex flex-col gap-4">
                <div className="flex flex-col gap-4 sm:flex-row">
                  <div className="flex w-full flex-col items-center gap-2 sm:w-40">
                    <div className="relative h-36 w-36 overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-200">
                      <img src={form.image || PLACEHOLDER} alt="" className="h-full w-full object-cover" onError={(e) => ((e.target as HTMLImageElement).src = PLACEHOLDER)} />
                    </div>
                    <input ref={cameraInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => onImageFile(e.target.files?.[0] ?? null)} />
                    <div className="flex flex-wrap justify-center gap-1.5">
                      <Btn type="button" size="sm" variant="secondary" onClick={() => cameraInputRef.current?.click()}>
                        <ImagePlus className="h-4 w-4" /> Zdjęcie
                      </Btn>
                      {form.image !== PLACEHOLDER ? (
                        <Btn type="button" size="sm" variant="ghost" onClick={() => setForm({ ...form, image: PLACEHOLDER })}>
                          <X className="h-4 w-4" /> Domyślne
                        </Btn>
                      ) : null}
                    </div>
                  </div>
                  <div className="grid flex-1 gap-4">
                    <Field label="Nazwa produktu">
                      <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="np. Sok jabłkowy 1 l" />
                    </Field>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={form.byWeight ? "Cena za kilogram (zł)" : "Cena (zł)"}>
                        <Input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="np. 4,99" />
                      </Field>
                      <Field label="Stawka VAT">
                        <select
                          value={String(form.vat)}
                          onChange={(e) => {
                            const v = e.target.value;
                            setForm({ ...form, vat: v === "zw" ? "zw" : (Number(v) as VatRate) });
                          }}
                          className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                        >
                          {VAT_RATES.map((r) => (
                            <option key={String(r)} value={String(r)}>
                              {r === "zw" ? "zw. (zwolniony)" : `${r}%`}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Kategoria">
                        <select
                          value={form.categoryId}
                          onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                          className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                        >
                          {sortedCats.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.emoji} {c.name}
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Kod kreskowy (opcjonalnie)">
                        <div className="flex gap-2">
                          <Input
                            value={form.barcode}
                            onChange={(e) => setForm({ ...form, barcode: e.target.value.replace(/\s/g, "") })}
                            placeholder="np. 5901234567890"
                            className="font-mono"
                          />
                          <Btn type="button" variant="secondary" onClick={() => setCamOpen(true)} title="Zeskanuj kod kamerą">
                            <Camera className="h-4 w-4" />
                          </Btn>
                        </div>
                      </Field>
                    </div>
                    <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-slate-50 p-3.5">
                      <input type="checkbox" checked={form.byWeight} onChange={(e) => setForm({ ...form, byWeight: e.target.checked })} className="h-5 w-5 accent-emerald-600" />
                      <span>
                        <span className="block font-bold text-slate-800">Produkt na wagę</span>
                        <span className="text-sm text-slate-500">Cena dotyczy kilograma. Przy sprzedaży kasjer wpisuje wagę.</span>
                      </span>
                    </label>
                  </div>
                </div>
                {error ? <Alert tone="error">{error}</Alert> : null}
                <div className="flex justify-end gap-2">
                  <Btn type="button" variant="secondary" onClick={() => setForm(null)} disabled={saving}>
                    Anuluj
                  </Btn>
                  <Btn type="submit" disabled={saving}>
                    {form.id ? "Zapisz zmiany" : "Dodaj produkt"}
                  </Btn>
                </div>
              </form>
            ) : null}
          </Modal>

          {/* Skanowanie kodu kamerą do formularza */}
          <CameraModal
            open={camOpen}
            onClose={() => setCamOpen(false)}
            onDetected={(code) => {
              if (form) setForm({ ...form, barcode: code.replace(/\s/g, "") });
              setCamOpen(false);
            }}
          />
        </>
      ) : null}

      {sub === "kategorie" ? (
        <>
          <div className="flex justify-end">
            <Btn onClick={() => { setCatError(""); setCatForm({ name: "", emoji: "" }); }}>
              <Plus className="h-5 w-5" /> Dodaj kategorię
            </Btn>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {sortedCats.map((c, i) => {
              const count = products.filter((p) => p.categoryId === c.id).length;
              return (
                <Card key={c.id} className="flex items-center gap-3 p-3.5">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl" style={{ background: c.color || "#e2e8f0" }}>
                    {c.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500">{count} produktów</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button onClick={() => moveCategory(c, -1)} disabled={i === 0} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="W górę">
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button onClick={() => moveCategory(c, 1)} disabled={i === sortedCats.length - 1} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label="W dół">
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button onClick={() => { setCatError(""); setCatForm({ id: c.id, name: c.name, emoji: c.emoji }); }} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-emerald-700" aria-label="Edytuj">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => removeCategory(c)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Usuń">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          <Modal open={catForm !== null} onClose={() => setCatForm(null)} title={catForm?.id ? "Edytuj kategorię" : "Nowa kategoria"} size="sm">
            {catForm ? (
              <form onSubmit={saveCategory} className="flex flex-col gap-4">
                <Field label="Nazwa kategorii">
                  <Input value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="np. Pieczywo" />
                </Field>
                <Field label="Ikona (emoji)" hint="Np. 🥖, 🧀, 🍎, 🧃">
                  <Input value={catForm.emoji} onChange={(e) => setCatForm({ ...catForm, emoji: e.target.value })} placeholder="🛒" className="max-w-[120px] text-center text-2xl" />
                </Field>
                {catError ? <Alert tone="error">{catError}</Alert> : null}
                <div className="flex justify-end gap-2">
                  <Btn type="button" variant="secondary" onClick={() => setCatForm(null)}>
                    Anuluj
                  </Btn>
                  <Btn type="submit">{catForm.id ? "Zapisz zmiany" : "Dodaj kategorię"}</Btn>
                </div>
              </form>
            ) : null}
          </Modal>
        </>
      ) : null}

      {sub === "rabaty" ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-2xl text-sm text-slate-500">
              Rabaty sklepu pojawiają się na kasie w kategorii <b>Rabaty</b>. Sprzedawca może dodać tylko rabaty z tej listy.
              Rabat procentowy liczy się od aktualnej wartości paragonu, kwotowy obniża paragon o podaną kwotę.
            </p>
            <Btn onClick={openDiscAdd}>
              <Plus className="h-5 w-5" /> Dodaj rabat
            </Btn>
          </div>
          {discounts.length === 0 ? (
            <Card>
              <EmptyState icon={<Tag className="h-10 w-10" />} title="Brak rabatów" text="Dodaj pierwszy rabat, np. „Karta lojalnościowa -10%”." />
            </Card>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {discounts.map((d) => (
                <Card key={d.id} className="flex items-center gap-3 p-4">
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-800">
                    <Tag className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold text-slate-900">{d.name}</div>
                    <div className="text-xs text-slate-500">{d.type === "percent" ? `rabat ${d.value}%` : `rabat kwotowy ${fmtPln(d.value)}`}</div>
                  </div>
                  <button onClick={() => openDiscEdit(d)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-emerald-700" aria-label="Edytuj">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button onClick={() => removeDiscount(d)} className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Usuń">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </Card>
              ))}
            </div>
          )}

          <Modal open={discForm !== null} onClose={() => setDiscForm(null)} title={discForm?.id ? "Edytuj rabat" : "Nowy rabat sklepu"} size="md">
            {discForm ? (
              <form onSubmit={saveDiscount} className="flex flex-col gap-4">
                <Field label="Nazwa rabatu (widoczna na kasie i paragonie)">
                  <Input value={discForm.name} onChange={(e) => setDiscForm({ ...discForm, name: e.target.value })} placeholder="np. Karta lojalnościowa -10%" />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Rodzaj rabatu">
                    <div className="flex rounded-xl bg-slate-100 p-1">
                      {(["percent", "amount"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDiscForm({ ...discForm, type: t })}
                          className={cx("h-10 flex-1 cursor-pointer rounded-lg text-sm font-bold transition", discForm.type === t ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600")}
                        >
                          {t === "percent" ? "Procent" : "Kwota"}
                        </button>
                      ))}
                    </div>
                  </Field>
                  <Field label={discForm.type === "percent" ? "Procent rabatu (%)" : "Kwota rabatu (zł)"}>
                    <Input inputMode="decimal" value={discForm.value} onChange={(e) => setDiscForm({ ...discForm, value: e.target.value.replace(/[^\d.,]/g, "") })} placeholder={discForm.type === "percent" ? "np. 10" : "np. 2,00"} />
                  </Field>
                </div>
                {discError ? <Alert tone="error">{discError}</Alert> : null}
                <div className="flex justify-end gap-2">
                  <Btn type="button" variant="secondary" onClick={() => setDiscForm(null)}>
                    Anuluj
                  </Btn>
                  <Btn type="submit">{discForm.id ? "Zapisz zmiany" : "Dodaj rabat"}</Btn>
                </div>
              </form>
            ) : null}
          </Modal>
        </>
      ) : null}
    </div>
  );
}
