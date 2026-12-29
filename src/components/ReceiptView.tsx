// Paragon w formacie drukarki termicznej (58 mm lub 80 mm). Używany na ekranie i do wydruku.
import type { Receipt, Store, VatRate, VatSummaryRow } from "@/lib/types";
import { discountLabel, vatFromGross } from "@/lib/cart";
import { fmtDateTime, fmtPlnPlain, fmtQty } from "@/lib/money";

const VAT_LETTER: Record<string, string> = { "23": "A", "8": "B", "5": "C", "0": "D", zw: "E" };

function vatRows(receipt: Receipt): VatSummaryRow[] {
  const map = new Map<VatRate, number>();
  for (const it of receipt.items) map.set(it.vat, (map.get(it.vat) ?? 0) + it.paidTotal);
  return [...map.entries()]
    .map(([rate, gross]) => {
      const v = vatFromGross(gross, rate);
      return { rate, gross, vat: v, net: gross - v };
    })
    .sort((a, b) => (a.rate === "zw" ? -1 : a.rate) - (b.rate === "zw" ? -1 : b.rate));
}

function Row({ left, right, bold }: { left: string; right: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}>
      <span className="min-w-0 break-words">{left}</span>
      <span className="shrink-0 tabular-nums">{right}</span>
    </div>
  );
}

function Dashes() {
  return <div className="overflow-hidden whitespace-nowrap select-none">--------------------------------</div>;
}

/** Zawartość paragonu (czysty tekst w układzie jak z drukarki). */
export function ReceiptContent({ receipt, store }: { receipt: Receipt; store: Store }) {
  const rows = vatRows(receipt);
  const dLabel = receipt.discountLabel || discountLabel([], receipt.discountTotal);
  return (
    <div className="font-mono leading-[1.35] text-black">
      <div className="text-center font-bold uppercase tracking-wide">{store.name}</div>
      {store.address ? <div className="text-center text-[0.92em]">{store.address}</div> : null}
      <div className="text-center text-[0.92em]">*** PARAGON FISKALNY ***</div>
      <div className="text-center text-[0.85em]">(wydruk demonstracyjny – symulacja)</div>
      <Dashes />
      <Row left={`Nr ${receipt.number}`} right="" />
      <Row left={fmtDateTime(receipt.createdAt)} right="" />
      <Row left={`Kasjer: ${receipt.staffName}`} right="" />
      {receipt.customerId ? <Row left={`Klient: ${receipt.customerName}`} right={receipt.customerNumber ?? ""} /> : null}
      <Dashes />
      {receipt.items.map((it, i) => (
        <div key={i} className="mb-0.5">
          <div className="break-words">
            {it.name} {VAT_LETTER[String(it.vat)]}
          </div>
          <Row
            left={`  ${fmtQty(it.qty, it.byWeight)} x ${fmtPlnPlain(it.unitPrice)}`}
            right={fmtPlnPlain(it.paidTotal)}
          />
          {it.discountShare > 0 ? <Row left="  rabat" right={`-${fmtPlnPlain(it.discountShare)}`} /> : null}
        </div>
      ))}
      <Dashes />
      {receipt.discountTotal > 0 ? (
        <>
          <Row left={`Rabat: ${dLabel || "rabat"}`} right={`-${fmtPlnPlain(receipt.discountTotal)}`} />
          <Row left="Suma przed rabatem" right={fmtPlnPlain(receipt.subtotal)} />
        </>
      ) : null}
      {rows.map((r) => (
        <div key={String(r.rate)}>
          <Row left={`Sprzed. opod. ${VAT_LETTER[String(r.rate)]} ${r.rate === "zw" ? "zw." : `${r.rate}%`}`} right={fmtPlnPlain(r.gross)} />
          <Row left={`Kwota PTU ${VAT_LETTER[String(r.rate)]}`} right={fmtPlnPlain(r.vat)} />
        </div>
      ))}
      <div className="my-1" />
      <Row left="SUMA PLN" right={fmtPlnPlain(receipt.subtotal)} bold />
      {receipt.discountTotal > 0 ? <Row left="RABAT" right={`-${fmtPlnPlain(receipt.discountTotal)}`} /> : null}
      {receipt.pointsUsed > 0 ? (
        <Row left={`Punkty (${receipt.pointsUsed.toFixed(2).replace(".", ",")} pkt)`} right={`-${fmtPlnPlain(Math.round(receipt.pointsUsed * 100))}`} />
      ) : null}
      <Row left="DO ZAPŁATY PLN" right={fmtPlnPlain(receipt.total)} bold />
      <Dashes />
      <Row left={receipt.payment === "card" ? "PŁATNOŚĆ KARTĄ" : "PŁATNOŚĆ GOTÓWKĄ"} right={fmtPlnPlain(receipt.total)} bold />
      {receipt.payment === "cash" ? (
        <>
          <Row left="Gotówka" right={fmtPlnPlain(receipt.cashGiven)} />
          <Row left="Reszta" right={fmtPlnPlain(receipt.change)} bold />
        </>
      ) : (
        <div className="text-center text-[0.92em]">Transakcja zaakceptowana (symulacja)</div>
      )}
      <Dashes />
      {receipt.customerId ? (
        <>
          <Row left="Punkty naliczone" right={`+${receipt.pointsEarned.toFixed(2).replace(".", ",")}`} />
          <Row left="Punkty zużyte" right={`-${receipt.pointsUsed.toFixed(2).replace(".", ",")}`} />
          <Dashes />
        </>
      ) : null}
      <div className="text-center text-[0.92em]">Liczba pozycji: {receipt.items.length}</div>
      <div className="text-center">{fmtDateTime(receipt.createdAt)}</div>
      <div className="my-1 text-center text-[0.92em]">Część niefiskalna</div>
      <div className="text-center font-bold">Dziękujemy i zapraszamy!</div>
      <div className="text-center text-[0.85em]">KasaSklep – symulator do nauki</div>
    </div>
  );
}

/** Paragon w oknie modalnym (podgląd na ekranie, np. z historii). */
export function ReceiptPreview({
  receipt,
  store,
  paperWidth = 58,
  scale = "screen",
}: {
  receipt: Receipt;
  store: Store;
  paperWidth?: 58 | 80;
  scale?: "screen" | "print";
}) {
  const w = paperWidth === 80 ? "80mm" : "58mm";
  const fontSize = scale === "print" ? (paperWidth === 80 ? "11px" : "9.5px") : paperWidth === 80 ? "12px" : "11.5px";
  return (
    <div
      className="mx-auto bg-white px-2 py-3 shadow-[0_1px_0_#e2e8f0,0_8px_24px_rgba(15,23,42,0.08)]"
      style={{ width: w, fontSize, fontFamily: "var(--font-mono)" }}
    >
      <ReceiptContent receipt={receipt} store={store} />
    </div>
  );
}
