// Stan startowy banku: tylko konto administratora (właściciela banku). Bez danych demo.
import type { BankState } from "./bank";

export const START_ADMIN_LOGIN = "admin";
export const START_ADMIN_PASSWORD = "";

export function buildInitialState(now: Date = new Date()): BankState {
  return {
    version: 2,
    admin: { id: "admin", name: "Administrator banku", login: START_ADMIN_LOGIN, password: START_ADMIN_PASSWORD },
    clients: [],
    staff: [],
    accounts: [],
    cards: [],
    txs: [],
    codes: [],
    deposits: [],
    loans: [],
    savingsRequests: [],
    savingsCloseRequests: [],
    taxes: [],
    salaries: [],
    kasaLinks: [],
    loyaltyLinks: [],
    payoutOrders: [],
    invoices: [],
    scheduled: [],
    standing: [],
    clock: { at: now.toISOString(), realAt: now.toISOString(), speed: 1 },
    seq: 1000,
  };
}
