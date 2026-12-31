import type { Account, BankState, Role } from "@/lib/bank";

export interface Actor {
  type: "client" | "staff" | "admin";
  id: string;
  name: string;
  role: Role;
  /** Klient będący właścicielem sklepu w kasie – widzi też konto firmowe sklepu. */
  storeOwner?: boolean;
}

export interface BankCtx {
  state: BankState;
  actor: Actor;
  busy: boolean;
  /** Aktualna data banku (czas symulowany). */
  now: Date;
  /** Konta dostępne dla zalogowanego klienta (osobiste, firmowe, sklep). */
  accounts: Account[];
  activeAccountId: string;
  setActiveAccountId: (id: string) => void;
  /** Wykonuje operację na najnowszym stanie z bazy (z zegarem banku) i zapisuje wynik. */
  run: (fn: (s: BankState, now: Date) => import("@/lib/command").Command | Promise<import("@/lib/command").Command>) => Promise<void>;
}
