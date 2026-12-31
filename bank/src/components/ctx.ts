import type { BankState, Role } from "@/lib/bank";

export interface Actor {
  type: "client" | "staff";
  id: string;
  name: string;
  role: Role;
}

export interface BankCtx {
  state: BankState;
  actor: Actor;
  busy: boolean;
  /** Wykonuje operację na najnowszym stanie z bazy i zapisuje wynik. */
  run: (fn: (s: BankState) => string | Promise<string>) => Promise<void>;
}

export type TabDef = { id: string; label: string };
