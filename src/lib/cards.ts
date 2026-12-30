// Karty do wydruku: lojalnościowe klientów oraz karty menedżerów/właścicieli (podnoszenie uprawnień).
// Rysowanie karty (canvas) i składanie pliku Word (.docx).
"use client";

import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  WidthType,
} from "docx";
import { code128Bars } from "./barcode";
import { managerCardCode } from "./staff-card";
import type { Customer, Staff } from "./types";

const W = 1004; // 85 mm przy 300 dpi
const H = 638; // 54 mm przy 300 dpi
const CARD_W_MM = 85;
const CARD_H_MM = 54;

interface CardTheme {
  title: string;
  footer: string;
  bg1: string;
  bg2: string;
  bg3: string;
  border: string;
  band1: string;
  band2: string;
  brand: string;
}

const CUSTOMER_THEME: CardTheme = {
  title: "Karta stałego klienta",
  footer: "1 punkt = 1 zł rabatu przy kolejnych zakupach",
  bg1: "#ecfdf5",
  bg2: "#ffffff",
  bg3: "#f0fdfa",
  border: "#10b981",
  band1: "#059669",
  band2: "#0d9488",
  brand: "#10b981",
};

const MANAGER_THEME: CardTheme = {
  title: "Karta menedżera",
  footer: "Skanuj przy kasie – uprawnienia na jeden paragon",
  bg1: "#f5f3ff",
  bg2: "#ffffff",
  bg3: "#ede9fe",
  border: "#8b5cf6",
  band1: "#7c3aed",
  band2: "#6d28d9",
  brand: "#7c3aed",
};

const OWNER_THEME: CardTheme = {
  title: "Karta właściciela",
  footer: "Skanuj przy kasie – uprawnienia na jeden paragon",
  bg1: "#fffbeb",
  bg2: "#ffffff",
  bg3: "#fef3c7",
  border: "#f59e0b",
  band1: "#d97706",
  band2: "#b45309",
  brand: "#d97706",
};

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawThemedCard(canvas: HTMLCanvasElement, spec: { code: string; name: string; storeName: string; theme: CardTheme }) {
  const { code, name, storeName, theme } = spec;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Tło karty
  ctx.clearRect(0, 0, W, H);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.bg1);
  bg.addColorStop(0.55, theme.bg2);
  bg.addColorStop(1, theme.bg3);
  roundRectPath(ctx, 10, 10, W - 20, H - 20, 46);
  ctx.fillStyle = bg;
  ctx.fill();

  // Ramka
  ctx.lineWidth = 7;
  ctx.strokeStyle = theme.border;
  ctx.stroke();

  // Pasek dekoracyjny u góry
  roundRectPath(ctx, 10, 10, W - 20, 96, 46);
  ctx.save();
  ctx.clip();
  const band = ctx.createLinearGradient(0, 0, W, 0);
  band.addColorStop(0, theme.band1);
  band.addColorStop(1, theme.band2);
  ctx.fillStyle = band;
  ctx.fillRect(10, 10, W - 20, 96);
  ctx.restore();

  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.font = "700 34px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(theme.title, 56, 60);
  ctx.font = "600 28px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(storeName.slice(0, 26), W - 56, 60);

  // Kod kreskowy (Code 128 z numeru karty)
  const { bars, modules } = code128Bars(code);
  const bcW = 760;
  const bcX = (W - bcW) / 2;
  const bcY = 138;
  const bcH = 168;
  const unit = bcW / modules;
  ctx.fillStyle = "#0f172a";
  for (const b of bars) {
    ctx.fillRect(bcX + b.x * unit, bcY, Math.max(1, b.w * unit), bcH);
  }

  // Numer karty
  ctx.fillStyle = "#0f172a";
  ctx.textAlign = "center";
  ctx.font = "800 54px ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";
  ctx.fillText(code.split("").join(" "), W / 2, 366);

  // Imię i nazwisko
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 44px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  ctx.fillText(name.slice(0, 34), W / 2, 448);

  // Stopka
  ctx.fillStyle = "#64748b";
  ctx.font = "500 26px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  ctx.fillText(theme.footer, W / 2, 532);

  ctx.fillStyle = theme.brand;
  ctx.font = "700 24px ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
  ctx.fillText("KasaSklep", W / 2, 594);
}

/** Rysuje kartę lojalnościową na podanym canvasie (zaokrąglony prostokąt, kod kreskowy, numer, imię i nazwisko). */
export function drawCard(canvas: HTMLCanvasElement, customer: Customer, storeName: string) {
  drawThemedCard(canvas, {
    code: customer.number,
    name: `${customer.firstName} ${customer.lastName}`,
    storeName,
    theme: CUSTOMER_THEME,
  });
}

/** Rysuje kartę menedżera/właściciela (osobny wygląd i kod kreskowy). */
export function drawStaffCard(canvas: HTMLCanvasElement, staff: Staff, storeName: string) {
  drawThemedCard(canvas, {
    code: managerCardCode(staff),
    name: staff.name,
    storeName,
    theme: staff.role === "owner" ? OWNER_THEME : MANAGER_THEME,
  });
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function cardImage(draw: (canvas: HTMLCanvasElement) => void): { data: Uint8Array; width: number; height: number } {
  const canvas = document.createElement("canvas");
  draw(canvas);
  const data = dataUrlToBytes(canvas.toDataURL("image/png"));
  // 85 x 54 mm w pikselach Worda (96 dpi)
  return { data, width: Math.round((CARD_W_MM / 25.4) * 96), height: Math.round((CARD_H_MM / 25.4) * 96) };
}

const NO_BORDER = {
  top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
};

interface CardSpec {
  key: string;
  title: string;
  description: string;
  draw: (canvas: HTMLCanvasElement) => void;
}

function cardCell(card: CardSpec | null, index: number): TableCell {
  if (!card) {
    return new TableCell({
      children: [new Paragraph("")],
      width: { size: 5000, type: WidthType.DXA },
      borders: NO_BORDER,
      margins: { top: 180, bottom: 180, left: 260, right: 260 },
    });
  }
  const img = cardImage(card.draw);
  return new TableCell({
    children: [
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            type: "png",
            data: img.data,
            transformation: { width: img.width, height: img.height },
            altText: {
              title: card.title,
              description: card.description,
              name: `karta-${index}`,
            },
          }),
        ],
      }),
    ],
    width: { size: 5000, type: WidthType.DXA },
    borders: NO_BORDER,
    margins: { top: 180, bottom: 180, left: 260, right: 260 },
  });
}

async function buildCardsDocx(
  cards: CardSpec[],
  single: boolean,
  docTitle: string,
  docDescription: string,
  emptyText: string,
): Promise<Blob> {
  const children: (Table | Paragraph)[] = [];
  const cols = single ? 1 : 2;

  if (single && cards.length === 1) {
    children.push(
      new Table({
        width: { size: 5000, type: WidthType.DXA },
        columnWidths: [5000],
        borders: NO_BORDER,
        rows: [new TableRow({ cantSplit: true, children: [cardCell(cards[0], 0)] })],
      }),
    );
  } else {
    for (let i = 0; i < cards.length; i += cols) {
      const cells: TableCell[] = [];
      for (let c = 0; c < cols; c++) cells.push(cardCell(cards[i + c] ?? null, i + c));
      children.push(
        new Table({
          width: { size: 10000, type: WidthType.DXA },
          columnWidths: [5000, 5000],
          borders: NO_BORDER,
          rows: [new TableRow({ cantSplit: true, children: cells })],
        }),
      );
    }
  }

  const doc = new Document({
    creator: "KasaSklep",
    title: docTitle,
    description: docDescription,
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: 340, bottom: 340, left: 340, right: 340 },
          },
        },
        children: children.length > 0 ? children : [new Paragraph(emptyText)],
      },
    ],
  });

  return Packer.toBlob(doc);
}

/** Tworzy plik .docx z kartami klientów: wszystkie karty (siatka 2 kolumny) albo jedna wybrana karta. */
export async function generateCardsDocx(customers: Customer[], storeName: string, single = false): Promise<Blob> {
  const cards: CardSpec[] = customers.map((c) => ({
    key: c.id,
    title: `Karta ${c.firstName} ${c.lastName}`,
    description: `Karta lojalnościowa numer ${c.number}`,
    draw: (canvas) => drawCard(canvas, c, storeName),
  }));
  return buildCardsDocx(
    cards,
    single,
    single && customers.length === 1 ? `Karta lojalnościowa ${customers[0].number}` : "Karty lojalnościowe klientów",
    "Karty lojalnościowe do wycięcia – wygenerowane w KasaSklep",
    "Brak klientów do wydrukowania kart.",
  );
}

/** Tworzy plik .docx z kartami menedżerów/właścicieli (do podnoszenia uprawnień przy kasie). */
export async function generateStaffCardsDocx(staff: Staff[], storeName: string, single = false): Promise<Blob> {
  const cards: CardSpec[] = staff.map((s) => ({
    key: s.id,
    title: `Karta ${s.name}`,
    description: `Karta menedżera/właściciela numer ${managerCardCode(s)}`,
    draw: (canvas) => drawStaffCard(canvas, s, storeName),
  }));
  return buildCardsDocx(
    cards,
    single,
    single && staff.length === 1 ? `Karta menedżera ${staff[0].name}` : "Karty menedżerów i właścicieli",
    "Karty menedżerów i właścicieli do wycięcia – wygenerowane w KasaSklep",
    "Brak menedżerów do wydrukowania kart.",
  );
}

/** Zapisuje plik z przeglądarki na dysk (pobranie). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function safeFileName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/Ł/g, "L")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}
