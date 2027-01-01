import type * as bank from "./bank";
type Operation =
  | "transfer"
  | "generateCode"
  | "payCode"
  | "openDeposit"
  | "closeDeposit"
  | "repayLoan"
  | "createVirtualCard"
  | "setCardActive"
  | "setCardLimits"
  | "createClient"
  | "updateClient"
  | "openAccount"
  | "setAccountStatus"
  | "setAccountDailyLimit"
  | "openCardForAccount"
  | "createBankEmployee"
  | "orderSalary"
  | "createInvoice"
  | "payInvoice"
  | "createScheduledTransfer"
  | "cancelScheduledTransfer"
  | "createStandingOrder"
  | "cancelStandingOrder"
  | "tellerCash"
  | "submitLoan"
  | "decideLoan"
  | "payByCard"
  | "payTax"
  | "setClockSpeed"
  | "advanceClock";
type Inputs = { [K in Operation]: Parameters<(typeof bank)[K]>[1] } & {
  openCurrencyAccount: { currency: string };
  exchangeCurrency: bank.ExchangeInput;
  saveTariff: bank.TariffInput;
  saveOffer: bank.OfferInput;
  withdrawOffer: { id: string };
  syncTaxes: object;
  rotateStaffPin: { staffId: string; pin: string };
  rotateCardPin: { cardId: string; pin: string };
  runAutomation: object;
};
export type Command = { [K in keyof Inputs]: { name: K; input: Inputs[K] } }[keyof Inputs];
export function command<K extends keyof Inputs>(name: K, input: Inputs[K]): Command {
  return { name, input } as Command;
}
