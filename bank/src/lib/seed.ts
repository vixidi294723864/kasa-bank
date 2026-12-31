// Dane demo banku (tworzone przy pierwszym uruchomieniu, gdy baza jest pusta).
import {
  addMonths,
  buildSchedule,
  monthKey,
  type Account,
  type BankCard,
  type BankStaff,
  type BankState,
  type Client,
} from "./bank";

function ean13(prefix: string): string {
  let base = prefix.replace(/\D/g, "");
  // "590" = Polska; dopełnij do 12 cyfr.
  base = (base + "000000000000").slice(0, 12);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  const check = (10 - (sum % 10)) % 10;
  return `${base}${check}`;
}

export function buildSeedState(now: Date = new Date()): BankState {
  const iso = (d: Date) => d.toISOString();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86400000);

  const clients: Client[] = [
    { id: "cli_anna", name: "Anna Nowak", email: "anna@bank.pl", password: "anna123", pin: "1234", phone: "500 100 200" },
    { id: "cli_jan", name: "Jan Kowalski", email: "jan@bank.pl", password: "jan123", pin: "2345", phone: "500 200 300" },
    { id: "cli_maria", name: "Maria Wiśniewska", email: "maria@bank.pl", password: "maria123", pin: "3456", phone: "500 300 400" },
  ];

  const staff: BankStaff[] = [
    { id: "st_teller1", name: "Marek Kasjer", role: "teller", pin: "1001", accountId: "acc_st_marek" },
    { id: "st_teller2", name: "Ola Bankowa", role: "teller", pin: "1002", accountId: "acc_st_ola" },
    { id: "st_manager1", name: "Ewa Kierownik", role: "manager", pin: "2002", accountId: "acc_st_ewa" },
  ];

  const accounts: Account[] = [
    { id: "acc_anna", ownerId: "cli_anna", ownerType: "client", kind: "personal", name: "Anna Nowak – konto osobiste", number: "12102000010000000000000101", balance: 420000, createdAt: iso(daysAgo(120)) },
    { id: "acc_jan", ownerId: "cli_jan", ownerType: "client", kind: "personal", name: "Jan Kowalski – konto osobiste", number: "12102000010000000000000202", balance: 185000, createdAt: iso(daysAgo(95)) },
    { id: "acc_maria", ownerId: "cli_maria", ownerType: "client", kind: "personal", name: "Maria Wiśniewska – konto osobiste", number: "12102000010000000000000303", balance: 760000, createdAt: iso(daysAgo(80)) },
    { id: "acc_maria_firma", ownerId: "cli_maria", ownerType: "client", kind: "business", name: "Firma Maria Usługi – konto firmowe", number: "12102000010000000000000404", balance: 1250000, createdAt: iso(daysAgo(60)) },
    { id: "acc_store", ownerId: "store_demo", ownerType: "store", kind: "business", name: "KasaSklep – konto firmowe sklepu", number: "12102000010000000000000505", balance: 890000, createdAt: iso(daysAgo(60)) },
    { id: "acc_bank", ownerId: "bank", ownerType: "bank", kind: "business", name: "BankSawrk – rachunek operacyjny", number: "12102000010000000000000606", balance: 5000000, createdAt: iso(daysAgo(120)) },
    { id: "acc_st_marek", ownerId: "st_teller1", ownerType: "staff", kind: "personal", name: "Marek Kasjer – konto osobiste", number: "12102000010000000000000707", balance: 320000, createdAt: iso(daysAgo(90)) },
    { id: "acc_st_ola", ownerId: "st_teller2", ownerType: "staff", kind: "personal", name: "Ola Bankowa – konto osobiste", number: "12102000010000000000000808", balance: 280000, createdAt: iso(daysAgo(70)) },
    { id: "acc_st_ewa", ownerId: "st_manager1", ownerType: "staff", kind: "personal", name: "Ewa Kierownik – konto osobiste", number: "12102000010000000000000909", balance: 410000, createdAt: iso(daysAgo(100)) },
  ];

  const cards: BankCard[] = [
    { id: "card_anna", accountId: "acc_anna", clientId: "cli_anna", number: "5160000011112222", barcode: ean13("590100000001"), pin: "4321", limitSingle: 100000, limitDaily: 300000, active: true, createdAt: iso(daysAgo(120)), spentToday: 0, spentDay: "" },
    { id: "card_jan", accountId: "acc_jan", clientId: "cli_jan", number: "5160000033334444", barcode: ean13("590100000002"), pin: "5432", limitSingle: 50000, limitDaily: 200000, active: true, createdAt: iso(daysAgo(95)), spentToday: 0, spentDay: "" },
    { id: "card_maria", accountId: "acc_maria_firma", clientId: "cli_maria", number: "5160000055556666", barcode: ean13("590100000003"), pin: "6543", limitSingle: 500000, limitDaily: 1000000, active: true, createdAt: iso(daysAgo(60)), spentToday: 0, spentDay: "" },
  ];

  const state: BankState = {
    version: 1,
    clients,
    staff,
    accounts,
    cards,
    txs: [],
    codes: [],
    deposits: [],
    loans: [],
    taxes: [],
    salaries: [],
    kasaLinks: [],
    payoutOrders: [],
    seq: 1000,
  };

  const pushTx = (accountId: string, type: BankState["txs"][number]["type"], amount: number, title: string, counterparty: string, at: Date, id: string) => {
    state.txs.push({ id, accountId, type, amount, title, counterparty, createdAt: iso(at), status: "done" });
  };

  // Kilka transakcji demo.
  pushTx("acc_anna", "cash_deposit", 50000, "Wpłata gotówkowa w placówce", "BankSawrk – placówka", daysAgo(20), "tx_s1");
  pushTx("acc_anna", "transfer_out", -30000, "Zakupy w KasaSklep", "KasaSklep – konto firmowe sklepu · 12102000010000000000000505", daysAgo(12), "tx_s2");
  pushTx("acc_store", "transfer_in", 30000, "Zakupy w KasaSklep", "Anna Nowak – konto osobiste · 12102000010000000000000101", daysAgo(12), "tx_s3");
  pushTx("acc_jan", "transfer_out", -15000, "Prezent dla Anny", "Anna Nowak – konto osobiste · 12102000010000000000000101", daysAgo(9), "tx_s4");
  pushTx("acc_anna", "transfer_in", 15000, "Prezent dla Anny", "Jan Kowalski – konto osobiste · 12102000010000000000000202", daysAgo(9), "tx_s5");
  pushTx("acc_maria_firma", "code_pay", -22500, "Płatność kodem 417283", "KasaSklep – konto firmowe sklepu", daysAgo(5), "tx_s6");
  pushTx("acc_store", "code_receive", 22500, "Płatność kodem 417283", "Maria Wiśniewska – Firma Maria Usługi", daysAgo(5), "tx_s7");
  pushTx("acc_st_marek", "salary", 700000, "Wynagrodzenie – BankSawrk", "BankSawrk", daysAgo(30), "tx_s8");
  pushTx("acc_bank", "salary", -700000, "Wynagrodzenie – Marek Kasjer", "Marek Kasjer", daysAgo(30), "tx_s9");
  state.salaries.push({ id: "wyn_seed1", staffId: "st_teller1", amount: 700000, title: "Wynagrodzenie listopad", createdAt: iso(daysAgo(30)), paidAt: iso(daysAgo(30)) });

  // Lokata demo: Jan, 5000 zł, 12 miesięcy, 6,5% (otwarta 2 miesiące temu).
  state.deposits.push({
    id: "lok_seed1",
    clientId: "cli_jan",
    accountId: "acc_jan",
    amount: 500000,
    ratePercent: 6.5,
    months: 12,
    openedAt: iso(addMonths(now, -2)),
    closesAt: iso(addMonths(now, 10)),
    status: "active",
    closedAt: null,
    interestPaid: 0,
  });
  pushTx("acc_jan", "deposit_open", -500000, "Lokata 12 mies. (6.5%)", "BankSawrk", addMonths(now, -2), "tx_s10");

  // Kredyt demo: Anna, kredyt 10 000 zł, 24 miesiące, 8% (zatwierdzony 1,5 miesiąca temu, pierwsza rata zapłacona).
  const loanStart = daysAgo(45);
  const installments = buildSchedule(1000000, 8, 24, loanStart);
  installments[0].status = "paid";
  installments[0].paidAt = installments[0].dueDate;
  installments[0].paidAmount = installments[0].total;
  state.loans.push({
    id: "krd_seed1",
    clientId: "cli_anna",
    accountId: "acc_anna",
    kind: "credit",
    amount: 1000000,
    ratePercent: 8,
    months: 24,
    purpose: "Nowy komputer do nauki",
    status: "approved",
    rejectReason: "",
    createdBy: "st_teller1",
    createdAt: iso(daysAgo(47)),
    decidedBy: "st_manager1",
    decidedAt: iso(daysAgo(46)),
    disbursedAt: iso(loanStart),
    installments,
  });
  pushTx("acc_anna", "loan_disbursement", 1000000, "Kredyt nr krd_seed1 – wypłata środków", "BankSawrk", loanStart, "tx_s11");
  pushTx("acc_anna", "loan_installment", -installments[0].total, "Rata 1/24 – kredyt nr krd_seed1", "BankSawrk", new Date(installments[0].paidAt as string), "tx_s12");

  // Drugi wniosek demo: Maria, hipoteczny, oczekuje na decyzję menedżera.
  state.loans.push({
    id: "krd_seed2",
    clientId: "cli_maria",
    accountId: "acc_maria",
    kind: "mortgage",
    amount: 30000000,
    ratePercent: 6.5,
    months: 240,
    purpose: "Mieszkanie 60 m²",
    status: "pending",
    rejectReason: "",
    createdBy: "st_teller1",
    createdAt: iso(daysAgo(1)),
    decidedBy: "",
    decidedAt: null,
    disbursedAt: null,
    installments: [],
  });

  // Podatki demo.
  const mk = monthKey(now);
  state.taxes.push(
    { id: "pod_vat", kind: "VAT", period: mk, amount: 0, note: "Kliknij „Odczytaj paragony kasy”, aby policzyć VAT z paragonów", status: "due", paidAt: null },
    { id: "pod_pit", kind: "PIT", period: mk, amount: 120000, note: "Zaliczka na podatek dochodowy (12%) – kwota demo", status: "due", paidAt: null },
    { id: "pod_zus", kind: "ZUS", period: mk, amount: 237210, note: "Składki ZUS – kwota demo", status: "due", paidAt: null },
  );

  return state;
}
