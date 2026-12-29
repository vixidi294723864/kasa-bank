// Dane startowe (demo): sklep, pracownicy, rabaty, klienci.
import type { Role, VatRate } from "./types";

export const DEMO_ADMIN = { login: "admin", password: "admin123" };

export const DEMO_STORE = {
  name: "Sklep Demo Sawrka",
  address: "ul. Przykładowa 12, 00-001 Warszawa",
  login: "demo",
  password: "sklep123",
  pointsPercent: 5,
  paperWidth: 58 as const,
};

export const DEMO_STAFF: { name: string; role: Role; pin: string }[] = [
  { name: "Anna Kowalska", role: "owner", pin: "0000" },
  { name: "Marek Nowak", role: "manager", pin: "1111" },
  { name: "Kasia Wiśniewska", role: "seller", pin: "2222" },
  { name: "Piotr Zieliński", role: "viewer", pin: "3333" },
];

export const DEMO_DISCOUNTS: { name: string; type: "percent" | "amount"; value: number }[] = [
  { name: "Karta lojalnościowa -10%", type: "percent", value: 10 },
  { name: "Promocja weekendowa -5%", type: "percent", value: 5 },
  { name: "Rabat 2 zł przy zakupach", type: "amount", value: 200 },
  { name: "Wyprzedaż końcówek -20%", type: "percent", value: 20 },
];

export const DEMO_CUSTOMERS: { firstName: string; lastName: string; number: string; points: number }[] = [
  { firstName: "Jan", lastName: "Kowalski", number: "12345678", points: 25.5 },
  { firstName: "Maria", lastName: "Nowak", number: "23456781", points: 100 },
  { firstName: "Piotr", lastName: "Wiśniewski", number: "34567812", points: 12.75 },
  { firstName: "Anna", lastName: "Wójcik", number: "45678123", points: 0 },
  { firstName: "Tomasz", lastName: "Kamiński", number: "56781234", points: 48.2 },
  { firstName: "Zofia", lastName: "Lewandowska", number: "67812345", points: 7.9 },
];

export interface SeedCategory {
  id: string;
  name: string;
  emoji: string;
  color: string;
  order: number;
}

export interface SeedProduct {
  id: string;
  name: string;
  price: number;
  vat: VatRate;
  categoryId: string;
  image: string;
  byWeight: boolean;
  unit: "szt" | "kg";
  barcode: string | null;
}
