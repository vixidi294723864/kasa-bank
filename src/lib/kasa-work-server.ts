import {couponFromRow,receiptFromRow,refundFromRow} from "./supabase-backend";
import "server-only";
import type { Backend } from "./backend";
import type { Role, Shift } from "./types";
import {
  getWorkGateFor,
  openShiftFor,
  closeShiftFor,
  startWorkFor,
  startBreakFor,
  endBreakFor,
  endWorkFor,
  WORK_SETTINGS_KEY,
  OVERTIME_GRANTS_KEY,
} from "./work-actions";
import { rpc } from "./kasa-pin-server";

export type WorkSnapshot = {
  name: string;
  role: Role;
  staff: string;
  store: string;
  shift: {
    id: string;
    store_id: string;
    opened_at: string;
    opened_by_id: string;
    opened_by_name: string;
    closed_at: string | null;
    closed_by_id: string | null;
    closed_by_name: string | null;
    work: Shift["work"];
    report: Shift["report"];
  } | null;
  settings: unknown;
  grants: unknown;
  close_receipts?:Record<string,unknown>[];
  close_refunds?:Record<string,unknown>[];
  close_coupons?:Record<string,unknown>[];
};
export const workOperations = {
  open: openShiftFor,
  close: closeShiftFor,
  start: startWorkFor,
  pause: startBreakFor,
  resume: endBreakFor,
  end: endWorkFor,
};

export async function loadWork(token: string, closing=false) {
  const snapshot = await rpc<WorkSnapshot | null>(closing?"kasa_pin_work_close_read":"kasa_pin_work_read", { p_token: token });
  if (!snapshot) return null;
  return workFromSnapshot(token,snapshot);
}

export function workFromSnapshot(token:string,snapshot:WorkSnapshot) {
  const { shift } = snapshot;
  const actor = { id: snapshot.staff, name: snapshot.name, role: snapshot.role };
  const open: Shift | null = shift
    ? {
        id: shift.id,
        storeId: shift.store_id,
        openedAt: shift.opened_at,
        openedById: shift.opened_by_id,
        openedByName: shift.opened_by_name,
        closedAt: shift.closed_at,
        closedById: shift.closed_by_id,
        closedByName: shift.closed_by_name,
        work: shift.work,
        report: shift.report,
      }
    : null;
  const backend = {
    mode: "supabase",
    listShifts: async (store: string) => (store === snapshot.store && open ? [open] : []),
    getSetting: async (store: string, key: string) =>
      store === snapshot.store
        ? key === WORK_SETTINGS_KEY
          ? snapshot.settings
          : key === OVERTIME_GRANTS_KEY
            ? snapshot.grants
            : null
        : null,
    listReceipts:async (store:string)=>store===snapshot.store?(snapshot.close_receipts??[]).map(receiptFromRow):[],
    listRefunds:async (store:string)=>store===snapshot.store?(snapshot.close_refunds??[]).map(refundFromRow):[],
    listCoupons:async (store:string)=>store===snapshot.store?(snapshot.close_coupons??[]).map(couponFromRow):[],
    saveShift: async (next: Shift) => {
      const result = await rpc("kasa_pin_work_save", {
        p_token: token,
        p_before: snapshot,
        p_shift: {
          id: next.id,
          store_id: next.storeId,
          opened_at: next.openedAt,
          opened_by_id: next.openedById,
          opened_by_name: next.openedByName,
          closed_at: next.closedAt,
          closed_by_id:next.closedById,
          closed_by_name:next.closedByName,
          report:next.report,
          work: next.work,
        },
      });
      if (result === "conflict") throw new WorkConflict();
      if (result !== "ok") throw Error("Brak uprawnień do zapisu zmiany.");
    },
  } satisfies Pick<Backend, "mode" | "getSetting" | "listShifts" | "saveShift" | "listReceipts" | "listRefunds" | "listCoupons">;
  // Shared work rules above use only these four repository methods.
  const repository = backend as Backend;
  return {
    repository,
    status: async () => {
      const gate = await getWorkGateFor(repository, snapshot.store, actor);
      return { role: actor.role, open: !!open, maySell: gate.ok, reason: gate.reason };
    },
    run: async (operation: keyof typeof workOperations) => {
      await workOperations[operation](actor, repository, snapshot.store);
    },
  };
}

export class WorkConflict extends Error {}
