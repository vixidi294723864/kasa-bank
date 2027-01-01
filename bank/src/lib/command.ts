import type * as bank from "./bank";
type Operation =
  | "transfer"
  | "generateCode"
  | "payCode"
  | "openDeposit"
  | "closeDeposit"
  | "repayLoan"
  | "forgiveLoan"
  | "forecloseLoan"
  | "submitForeclosureComplaint"
  | "decideForeclosureComplaint"
  | "setLoanPenaltyPercent"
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
  | "submitSavingsRequest"
  | "decideSavingsRequest"
  | "requestCloseSavingsAccount"
  | "decideSavingsCloseRequest"
  | "transferToSavings"
  | "closeSavingsAccount"
  | "payByCard"
  | "payTax"
  | "setClockSpeed"
  | "advanceClock"
  | "setCardControls"
  | "atmWithdraw"
  | "atmDeposit"
  | "refundCardCommission"
  | "moveBankCash"
  | "moveCashToBank"
  | "openTellerShift"
  | "closeTellerShift"
  | "approveTellerShift"
  | "createServiceTicket"
  | "assignServiceTicket"
  | "updateServiceTicket"
  | "submitComplaint"
  | "assignComplaint"
  | "recommendComplaint"
  | "decideComplaint"
  | "saveRecipient"
  | "updateRecipient"
  | "deleteRecipient"
  | "toggleRecipientFavorite"
  | "setBudget"
  | "setTxCategory"
  | "markNotificationRead"
  | "markAllNotificationsRead"
  | "accountStatement"
  | "spendAnalysis";
type Inputs = { [K in Operation]: Parameters<(typeof bank)[K]>[1] } & {
  createBankEmployee: { password: string; pin: string };
  setEmployeeClientLogin: { staffId: string; email: string; password: string };
  openCurrencyAccount: { currency: string };
  exchangeCurrency: bank.ExchangeInput;
  saveTariff: bank.TariffInput;
  activateTariff: { tariffId: string };
  saveOffer: bank.OfferInput;
  withdrawOffer: { id: string };
  syncTaxes: object;
  setCardControls: Parameters<typeof bank.setCardControls>[1];
  atmWithdraw: Parameters<typeof bank.atmWithdraw>[1];
  atmDeposit: Parameters<typeof bank.atmDeposit>[1];
  refundCardCommission: Parameters<typeof bank.refundCardCommission>[1];
  moveBankCash: Parameters<typeof bank.moveBankCash>[1];
  openTellerShift: Parameters<typeof bank.openTellerShift>[1];
  closeTellerShift: Parameters<typeof bank.closeTellerShift>[1];
  approveTellerShift: Parameters<typeof bank.approveTellerShift>[1];
  createServiceTicket: Parameters<typeof bank.createServiceTicket>[1];
  assignServiceTicket: Parameters<typeof bank.assignServiceTicket>[1];
  updateServiceTicket: Parameters<typeof bank.updateServiceTicket>[1];
  submitComplaint: Parameters<typeof bank.submitComplaint>[1];
  assignComplaint: Parameters<typeof bank.assignComplaint>[1];
  recommendComplaint: Parameters<typeof bank.recommendComplaint>[1];
  decideComplaint: Parameters<typeof bank.decideComplaint>[1];
  saveRecipient: Parameters<typeof bank.saveRecipient>[1];
  updateRecipient: Parameters<typeof bank.updateRecipient>[1];
  deleteRecipient: Parameters<typeof bank.deleteRecipient>[1];
  toggleRecipientFavorite: Parameters<typeof bank.toggleRecipientFavorite>[1];
  setBudget: { clientId: string; category: string; currency?: string; amount: number };
  setTxCategory: { txId: string; category: string };
  markNotificationRead: { id: string };
  markAllNotificationsRead: object;
  accountStatement: { accountId: string; from: string; to: string };
  spendAnalysis: { clientId?: string; month: string; currency?: string };
  rotateStaffPin: { staffId: string; pin: string };
  rotateCardPin: { cardId: string; pin: string };
  runAutomation: object;
};
export type Command = { [K in keyof Inputs]: { name: K; input: Inputs[K] } }[keyof Inputs];
export function command<K extends keyof Inputs>(name: K, input: Inputs[K]): Command {
  return { name, input } as Command;
}
