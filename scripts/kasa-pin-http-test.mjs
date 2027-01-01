import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { PGlite } from "@electric-sql/pglite";
const origin = "http://127.0.0.1:4310";
const db = new PGlite();
await db.exec("create role anon;create role authenticated;create role service_role bypassrls");
await db.exec(fs.readFileSync("supabase/schema.sql", "utf8").split("insert into admins")[0]);
await db.exec(
  "insert into stores(id,name,login,password_hash) values('s','Shop','shop','legacy');insert into staff(id,store_id,name,role,pin_hash) values('o','s','Owner','owner','legacy'),('p','s','Seller','seller','legacy'),('m','s','Manager','manager','legacy')",
);
for (const migration of ["kasa-pin", "kasa-pin-management", "kasa-pin-work", "kasa-pin-sale","kasa-pin-scanner","kasa-pin-pay","kasa-pin-overtime","kasa-pin-catalog","kasa-pin-cron","kasa-pin-bank-checkout","kasa-pin-payout","kasa-pin-customers","kasa-pin-promotions"])
  await db.exec(fs.readFileSync("supabase/" + migration + ".sql", "utf8"));
await db.exec(`
  insert into categories(id,store_id,name) values ('food','s','Żywność');
  insert into products(id,store_id,name,price,category_id) values('item','s','Produkt testowy',500,'food');
  insert into customers(id,store_id,first_name,last_name,number,points) values('customer','s','Test','Klient','8888',10);
  insert into app_settings(store_id,key,value) values('s','work_settings','{"weeklyOvertimePoolMinutes":120}'::jsonb);
  insert into pay_bonuses(id,store_id,staff_id,name,amount,kind) values ('bonus','s','p','Premia',400,'bonus'),('penalty','s','p','Kara',100,'penalty');
`);
for (const migration of ["bank", "bank-cutover"])
  await db.exec(fs.readFileSync("supabase/" + migration + ".sql", "utf8"));
const stamp = new Date().toISOString();
const number = "5160000011112222";
const state = {
  version: 2, seq: 1000, clients: [{ id: "buyer", name: "Test Buyer", email: "buyer@example.invalid", pin: "", password: "", phone: "" }], staff: [],
  accounts: [
    { id: "buyer-account", ownerType: "client", ownerId: "buyer", balance: 10000, name: "Kupujący", number: "test", status: "active", kind: "checking" },
    { id: "shop-account", ownerType: "store", ownerId: "s", balance: 100000, name: "Sklep", number: "test-shop", status: "active", kind: "business" },
  ],
  cards: [{ accountId: "buyer-account", clientId: "buyer", number, pin: "pin1:synthetic", active: true, limitSingle: 4999, limitDaily: 9999 }],
  clock: { at: stamp, realAt: stamp, speed: 0 },
  txs: [], codes: [], deposits: [], loans: [], taxes: [], salaries: [], kasaLinks: [],
  payoutOrders: [], invoices: [], scheduled: [], standing: [],
};
await db.query("insert into bank_records(id,data,updated_at) values('demo',$1,$2)", [state, stamp]);
let dropBankResponse = false;
let failReceipt = false;
let dropPayoutResponse = false;
let forwarded = 0;
const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  try {
    if (req.url.startsWith("/api/kasa/")) {
      assert.equal(req.headers["x-bank-key"], process.env.BANK_API_KEY);
      forwarded++;
      if (!["/api/kasa/checkout","/api/kasa/payout-batch"].includes(req.url)) return res.end('{"ok":true}');
      const chunks = [];
      for await (const data of req) chunks.push(data);
      const body = Buffer.concat(chunks);
      const out = await fetch("http://127.0.0.1:4312"+req.url, {
        method: "POST", body,
        headers: {"Content-Type":"application/json","x-bank-key":req.headers["x-bank-key"],"idempotency-key":req.headers["idempotency-key"]},
      });
      const result = await out.text();
      if (out.status >= 500) console.error("Synthetic bank request failed", JSON.parse(body).command, out.status);
      if (dropBankResponse && JSON.parse(body).command === "charge") {
        dropBankResponse = false;
        return res.destroy();
      }
      if (req.url.endsWith("/payout-batch") && dropPayoutResponse) {
        dropPayoutResponse=false;
        return res.destroy();
      }
      res.statusCode = out.status;
      return res.end(result);
    }
    if (req.headers.apikey === process.env.BANK_SUPABASE_SERVICE_KEY) {
      const path = new URL(req.url,"http://127.0.0.1");
      const endpoints = {
        "/rest/v1/staff": "select id,name,role,store_id from staff",
        "/rest/v1/stores": "select id,name from stores",
        "/rest/v1/receipts": "select id,total,created_at from receipts",
      };
      if (endpoints[path.pathname]) return res.end(JSON.stringify((await db.query(endpoints[path.pathname])).rows));
      if (path.pathname === "/rest/v1/rpc/bank_payment_allowed") {
        return res.end(JSON.stringify((await db.query("select bank_payment_allowed() as allowed")).rows[0].allowed));
      }
      assert.equal(path.pathname, "/rest/v1/bank_records");
      if (req.method === "GET") {
        return res.end(JSON.stringify((await db.query("select data,updated_at::text from bank_records where id='demo'")).rows));
      }
      assert.equal(req.method, "PATCH");
      let raw = "";
      for await (const data of req) raw += data;
      const payload = JSON.parse(raw), revision = path.searchParams.get("updated_at").slice(3);
      return res.end(JSON.stringify((await db.query(
        "update bank_records set data=$1,updated_at=$2 where id='demo' and updated_at=$3 returning id",
        [payload.data,payload.updated_at,revision],
      )).rows));
    }
    assert.equal(req.headers.apikey, process.env.KASA_SUPABASE_SERVICE_KEY);
    if (req.url.startsWith("/rest/v1/staff?"))
      return res.end(JSON.stringify((await db.query("select id,name,role from staff where store_id='s'")).rows));
    if (req.url.startsWith("/rest/v1/stores?")) {
      const rows = (
        await db.query("select id,name,address,points_percent,paper_width,blocked from stores where id='s'")
      ).rows;
      return res.end(JSON.stringify(req.url.includes("id=eq.") ? rows[0] : rows));
    }
    const fn = req.url.split("/").at(-1);
    assert.match(
      fn,
      /^kasa_pin_(ready|bootstrap|login|session|logout|issue|management_ready|manage_staff|store_settings|work_read|work_close_read|work_save|reports|report_save|pay_edit|overtime_read|overtime_save|catalog_read|catalog_write|cron_read|cron_stores|cron_commit|scan|sale_read|sale_result|sale_commit|sale_history|checkout_read|checkout_reserve|checkout_actor|checkout_finish|payout_sources|payout_read|payout_reserve|payout_finish|customers|customer_write|promotions_read|promotion_write|coupon_write|setting_write)$/,
    );
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const params = JSON.parse(raw || "{}");
    if (fn === "kasa_pin_checkout_finish" && failReceipt) {
      failReceipt = false;
      res.statusCode = 503;
      return res.end("{}");
    }
    const args = Object.entries(params);
    for (const [key] of args) assert.match(key, /^p_[a-z_]+$/);
    const query =
      "select " +
      (fn === "kasa_pin_session" ? "* from " : "") +
      fn +
      "(" +
      args.map(([key], i) => key + " => $" + (i + 1)).join(",") +
      ")" +
      (fn === "kasa_pin_session" ? "" : " as result");
    const { rows } = await db.query(
      query,
      args.map(([, value]) => value),
    );
    res.end(JSON.stringify(fn === "kasa_pin_session" ? rows : rows[0].result));
  } catch (error) {
    console.error(error.message);
    res.statusCode = 500;
    res.end("{}");
  }
});
server.listen(4311, "127.0.0.1");
const post = (path, payload, cookie = "", source = origin) =>
  fetch(origin + path, {
    method: "POST",
    headers: {
      Origin: source,
      Cookie: cookie,
      "x-bank-request": "1",
      "Content-Type": "application/json",
      "Idempotency-Key": crypto.randomUUID(),
    },
    body: JSON.stringify(payload),
  });
const auth = (body, cookie) => post("/api/kasa-auth", body, cookie);
try {
  assert.equal(
    (await auth({ action: "bootstrap", secret: process.env.KASA_BOOTSTRAP_SECRET, pin: "8231" })).status,
    200,
  );
  const login = await auth({ action: "login", store: "s", staff: "o", pin: "8231" });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("set-cookie"), /HttpOnly; SameSite=strict/i);
  const owner = login.headers.get("set-cookie").split(";")[0];
  const profile = await (await auth({ action: "profile" }, owner)).json();
  assert.deepEqual(profile.person, { staff_id: "o", store_id: "s", role: "owner" });
  assert.ok(!JSON.stringify(profile).includes("pin_hash"));
  assert.equal((await post("/api/bank/pay", {}, owner)).status, 503);
  assert.equal(forwarded, 0);
  await db.exec("revoke all on all tables in schema public from anon,authenticated");
  assert.equal((await auth({ action: "issue", staff: "p", pin: "8151", active: true }, owner)).status, 200);
  const sellerLogin = await auth({ action: "login", store: "s", staff: "p", pin: "8151" });
  const seller = sellerLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await post("/api/bank/payouts", {}, seller)).status, 403);
  assert.equal((await post("/api/bank/pay", {}, seller, "https://example.invalid")).status, 403);
  assert.equal((await post("/api/kasa-work", { action: "open" }, seller)).status, 400);
  assert.equal((await post("/api/kasa-work", { action: "open" }, owner)).status, 200);
  assert.equal((await post("/api/kasa-work", { action: "start" }, seller)).status, 200);
  assert.equal((await post("/api/kasa-work", { action: "pause" }, seller)).status, 200);
  assert.equal((await post("/api/bank/pay", {}, seller)).status, 403);
  assert.equal((await post("/api/kasa-work", { action: "resume" }, seller)).status, 200);
  assert.equal((await post("/api/bank/pay", {}, seller)).status, 503);
  assert.equal(forwarded, 0);
  const sale=(command,cookie=seller)=>post("/api/kasa-sale",command,cookie);
  const baseSale={action:"sale",lines:[{productId:"item",qty:2,price:1}],customerId:"customer",pointsCents:200,method:"cash",cashGiven:1000,expectedTotal:800};
  assert.equal((await sale({...baseSale,expectedTotal:2,operation:crypto.randomUUID()})).status,400);
  const command={...baseSale,operation:crypto.randomUUID()};
  const receipts=await Promise.all([sale(command),sale(command)]);
  assert.deepEqual(receipts.map(r=>r.status),[200,200]);
  const first=(await receipts[0].json()).receipt;
  assert.equal(first.total,800);
  assert.equal(first.change,200);
  const replay=(await receipts[1].json()).receipt;
  assert.deepEqual(first,replay);
  const viewReceipt=await (await sale({action:"history"})).json();
  assert.equal(viewReceipt.receipts.length,1);
  const refund={action:"refund",operation:crypto.randomUUID(),receiptId:first.id,method:"points",picks:{0:1}};
  const receiptAfter=await(await sale(refund)).json();
  assert.equal(receiptAfter.receipt.refundedTotal,400);
  assert.equal((await sale({...refund,operation:crypto.randomUUID(),picks:{0:2}})).status,400);
  assert.deepEqual(await(await sale(refund)).json(),receiptAfter);
  assert.equal((await sale({...command,cashGiven:900})).status,409);
  // Independent concurrent checkouts must either serialize at commit or ask the client to retry.
  const a={...baseSale,operation:crypto.randomUUID()}, b={...baseSale,operation:crypto.randomUUID()};
  const responses=await Promise.all([sale(a),sale(b)]);
  assert.ok(responses.every(r=>r.status===200||r.status===409));
  for(const [index,response] of responses.entries()){
    if(response.status===409)assert.equal((await sale(index===0?a:b)).status,200);
  }
  assert.equal((await db.query("select count(distinct number)::integer as n from receipts")).rows[0].n,3);
  assert.equal((await db.query("select count(*)::integer as n from refunds")).rows[0].n,1);
  const operation=crypto.randomUUID();
  const checkout={action:"checkout-reserve",operation,lines:[{productId:"item",qty:1,price:1}],
    expectedTotal:500,customerId:"customer",pointsCents:0};
  assert.equal((await sale({...checkout,expectedTotal:1})).status,400);
  assert.equal((await sale({...baseSale,method:"card",operation:crypto.randomUUID()})).status,400);
  const reserved=await(await sale(checkout)).json();
  assert.equal(reserved.checkout.amount,500);
  assert.equal(reserved.checkout.status,"pending");
  assert.equal((await sale({...baseSale,operation:crypto.randomUUID()})).status,409);
  assert.equal((await post("/api/kasa-work",{action:"close"},owner)).status,409);
  const charge={action:"checkout-charge",operation,method:"card",cardNumber:number,pin:"",amount:1};
  assert.equal((await sale(charge,owner)).status,403);
  dropBankResponse=true;
  assert.equal((await(await sale(charge)).json()).checkout.status,"pending");
  const lookup={action:"checkout-status",operation};
  failReceipt=true;
  assert.equal((await(await sale(lookup,owner)).json()).checkout.status,"pending");
  const outcomes=await Promise.all([sale(lookup,owner),sale({...lookup,action:"checkout-cancel"})]);
  const [checked,cancelled]=await Promise.all(outcomes.map(r=>r.json()));
  assert.equal(checked.checkout.status,"paid");
  assert.deepEqual(checked,cancelled);
  assert.equal(checked.checkout.receipt.total,500);
  assert.equal((await db.query("select count(*)::int n from receipts where id=$1",[checked.checkout.receipt.id])).rows[0].n,1);
  const balance=async()=> (await db.query("select data from bank_records")).rows[0].data.accounts.find(x=>x.id==="buyer-account").balance;
  assert.equal(await balance(),9500);
  const stopped=crypto.randomUUID();
  assert.equal((await sale({...checkout,operation:stopped})).status,200);
  assert.equal((await(await sale({action:"checkout-cancel",operation:stopped})).json()).checkout.status,"cancelled");
  assert.equal((await(await sale({...charge,operation:stopped})).json()).checkout.status,"cancelled");
  assert.equal(await balance(),9500);
  const openedScan=await (await post("/api/kasa-scan",{action:"open"},owner)).json();
  assert.ok(openedScan.pair);
  assert.equal((await post("/api/kasa-scan",{action:"join",code:openedScan.code},seller)).status,403);
  const phoneLogin=await auth({action:"login",store:"s",staff:"o",pin:"8231"});
  const phone=phoneLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await post("/api/kasa-scan",{action:"join",code:openedScan.code},phone)).status,200);
  const scanEvent={action:"send",pair:openedScan.pair,event:crypto.randomUUID(),barcode:"5901234"};
  assert.equal((await post("/api/kasa-scan",scanEvent,phone)).status,200);
  assert.equal((await post("/api/kasa-scan",scanEvent,phone)).status,200);
  const events=await (await post("/api/kasa-scan",{action:"poll",pair:openedScan.pair,after:0},owner)).json();
  assert.equal(events.events.length,1);
  assert.equal(events.events[0].barcode,"5901234");
  assert.equal((await post("/api/kasa-work", { action: "end" }, seller)).status, 200);
  assert.equal((await auth({ action: "logout" }, seller)).status, 200);
  assert.equal((await post("/api/bank/pay", {}, seller)).status, 401);
  const { chromium } = await import("playwright-core");
  const binary = (await import("@sparticuz/chromium")).default;
  const browser = await chromium.launch({
    executablePath: await binary.executablePath(),
    args: binary.args.filter((x) => !x.includes("disable-web-security")),
  });
  try {
    const page = await browser.newPage();
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:4310\/)/, (r) => r.abort());
    await page.goto(origin + "/sklep");
    await page.getByLabel("Identyfikator sklepu").fill("s");
    await page.getByLabel("Identyfikator pracownika").fill("o");
    await page.getByLabel("PIN pracownika").fill("8231");
    await page.getByRole("button", { name: "Zaloguj", exact: true }).click();
    await page.waitForURL("**/kasa");
    await page.getByText("Zmiana otwarta", { exact: true }).waitFor();
    await page.getByRole("button",{name:/Produkt testowy/}).click();
    await page.getByRole("button",{name:"Do płatności"}).click();
    await page.getByRole("button",{name:/Gotówka/}).first().click();
    await page.getByPlaceholder("np. 50,00").fill("10");
    await page.getByRole("button",{name:/Zapłacone gotówką/}).click();
    await page.getByRole("button",{name:"Gotowe",exact:true}).waitFor();
    await page.getByRole("button",{name:"Gotowe",exact:true}).click();
    await page.getByRole("button",{name:/Produkt testowy/}).click();
    await page.getByRole("button",{name:"Do płatności"}).click();
    await page.getByPlaceholder("Numer karty lub kod kreskowy").fill(number);
    dropBankResponse=true;
    await page.getByRole("button",{name:/Zapłać przez bank/}).click();
    await page.getByText(/Oczekująca płatność BankSawrk/).waitFor();
    await page.reload();
    await page.getByRole("button",{name:"Gotowe",exact:true}).click();
    assert.equal(await balance(),9000);
    await page.goto(origin + "/skaner");
    await page.getByText("Sesja PIN działa.", { exact: false }).waitFor();
    await page.goto(origin + "/admin");
    await page.getByLabel("Klucz administratora systemu").fill(process.env.KASA_SYSTEM_ADMIN_SECRET);
    await page.getByRole("button", { name: "Zaloguj administratora" }).click();
    await page.getByRole("button", { name: "Zablokuj", exact: true }).waitFor();
  } finally {
    await browser.close();
  }
  assert.equal((await post("/api/kasa-work",{action:"close"},owner)).status,200);
  const closed=(await db.query("select report from shifts where closed_at is not null")).rows[0].report;
  assert.ok(closed);
  const overtime=(body,cookie=owner)=>post("/api/kasa-overtime",body,cookie);
  const grant={action:"grant",operation:crypto.randomUUID(),staffId:"p",day:"2027-01-01",hours:1.25};
  assert.equal((await overtime(grant)).status,200);
  assert.equal((await overtime(grant)).status,200);
  assert.equal((await overtime({...grant,operation:crypto.randomUUID(),hours:1})).status,400);
  const grants=(await(await overtime({action:"list"})).json()).grants;
  assert.equal(grants.length,1);
  const sellerAgain=(await auth({action:"login",store:"s",staff:"p",pin:"8151"})).headers.get("set-cookie").split(";")[0];
  assert.equal((await overtime({...grant,operation:crypto.randomUUID()},sellerAgain)).status,403);
  assert.equal((await overtime({action:"respond",operation:crypto.randomUUID(),grant:grants[0].id,accept:true},sellerAgain)).status,200);
  const catalog=(body,cookie=owner)=>post("/api/kasa-catalog",body,cookie);
  const catalogProduct={id:"test-import",name:"Import testowy",price:123,vat:23,categoryId:"food",byWeight:false,image:"/images/placeholder.svg",barcode:"99999"};
  assert.equal((await catalog({action:"products",rows:[catalogProduct]},sellerAgain)).status,403);
  assert.equal((await catalog({action:"products",rows:[catalogProduct,{...catalogProduct,id:"bad",categoryId:"foreign"}]})).status,400);
  assert.equal((await db.query("select count(*)::int as n from products where id='test-import'")).rows[0].n,0);
  assert.equal((await catalog({action:"products",rows:[catalogProduct]})).status,200);
  assert.equal((await db.query("select price from products where id='test-import'")).rows[0].price,123);
  await db.exec(`insert into app_settings(store_id,key,value) values('s','coupon_settings',
    '{"enabled":true,"dailyCount":1,"allowedTypes":["percent"],"maxPercent":10,"validityDays":7}'::jsonb)`);
  assert.equal((await fetch(origin+"/api/cron/automation")).status,401);
  const runCron=()=>fetch(origin+"/api/cron/automation",{headers:{Authorization:"Bearer "+process.env.CRON_SECRET}});
  assert.equal((await runCron()).status,200);
  assert.equal((await runCron()).status,200);
  assert.equal((await db.query("select count(*)::integer as n from coupons where source='auto'")).rows[0].n,1);
  const reportId=(await db.query("select id from shifts where closed_at is not null")).rows[0].id;
  const pay=(command,cookie=owner)=>post("/api/kasa-pay",command,cookie);
  assert.equal((await pay({action:"summary"},seller)).status,403);
  const draft=await(await pay({action:"summary",period:"all"})).json();
  const revision=draft.reports.find(report=>report.id===reportId).revision;
  assert.equal((await pay({action:"submit",shift:reportId,revision:"old",regular:{p:1}})).status,409);
  assert.equal((await pay({action:"submit",shift:reportId,revision,regular:{foreign:1}})).status,400);
  assert.equal((await pay({action:"submit",shift:reportId,note:"Test",revision,regular:{p:1.25},overtime:{p:0.5}})).status,200);
  assert.equal((await pay({action:"approve",shift:reportId})).status,200);
  const rates={action:"rates",revision:draft.payRevision,seller:2400,manager:3000};
  assert.equal((await pay(rates)).status,200);
  assert.equal((await pay({...rates,seller:2500})).status,409);
  const adjustment={action:"add-adjustment",operation:crypto.randomUUID(),staff:"p",name:"Testowa korekta",amount:180,kind:"allowance"};
  assert.equal((await pay(adjustment)).status,200);
  assert.equal((await pay(adjustment)).status,200);
  assert.equal((await pay({...adjustment,amount:181})).status,409);
  const adjustmentId="bon_"+adjustment.operation;
  assert.equal((await pay({action:"remove-adjustment",id:adjustmentId})).status,200);
  assert.equal((await pay(adjustment)).status,409);
  assert.equal((await db.query("select count(*)::int n from kasa_private.retired_pay_adjustments where id=$1",[adjustmentId])).rows[0].n,1);
  const summary=await (await pay({action:"summary",period:"all"})).json();
  assert.equal(summary.reports[0].status,"approved");
  const sellerPay=summary.rows.find(r=>r.id==="p");
  assert.equal(sellerPay.bonuses,300);
  assert.equal(sellerPay.rate,2400);
  assert.equal(sellerPay.regularHours,1.25);
  assert.equal(sellerPay.overtimeHours,0.5);
  assert.equal((await auth({action:"issue",staff:"m",pin:"8271",active:true},owner)).status,200);
  const managerResponse=await auth({action:"login",store:"s",staff:"m",pin:"8271"});
  const manager=managerResponse.headers.get("set-cookie").split(";")[0];
  assert.equal((await pay({action:"summary"},manager)).status,403);
  assert.ok(summary.rows.every(r=>Number.isFinite(r.total)));
  assert.equal((await pay({action:"payout-quote",period:"all"})).status,403);
  await db.exec("insert into kasa_private.payout_cutovers(store_id,payroll_after) values('s',now()-interval '1 day')");
  assert.equal((await pay({action:"payout-quote",period:"all"},sellerAgain)).status,403);
  const payoutQuote=await(await pay({action:"payout-quote",period:"all"})).json();
  assert.ok(payoutQuote.items?.length>0,JSON.stringify(payoutQuote));
  assert.equal(payoutQuote.items.find(row=>row.staffId==="p").amount,sellerPay.total);
  const reserve={action:"payout-reserve",period:"all",revision:payoutQuote.revision};
  const payoutBatch=(await(await pay(reserve)).json()).batch;
  assert.ok(payoutBatch?.id);
  assert.ok([400,409].includes((await pay(reserve)).status));
  const payoutSend={action:"payout-send",id:payoutBatch.id,items:[{staffId:"p",amount:1}]};
  dropPayoutResponse=true;
  assert.equal((await(await pay(payoutSend)).json()).batch.result,null);
  const settled=(await(await pay(payoutSend)).json()).batch;
  assert.equal(settled.result.items.find(row=>row.staffId==="p").status,"paid");
  const bankPaid=(await db.query("select data from bank_records")).rows[0].data;
  assert.equal(bankPaid.payoutOrders.filter(order=>order.kasaBatchId===payoutBatch.id).length,1);
  assert.equal(bankPaid.txs.filter(tx=>tx.type==="salary"&&tx.accountId==="shop-account").length,1);
  assert.equal((await(await pay({action:"payout-quote",period:"currentMonth"})).json()).items.length,0);
  assert.equal((await sale({action:"customers-list"},sellerAgain)).status,403);
  const customerEdit={action:"customers-save",id:"test-customer",revision:null,firstName:"Test",lastName:"Customer",number:"54321111",points:5};
  assert.equal((await sale(customerEdit,manager)).status,403);
  assert.equal((await sale(customerEdit,owner)).status,200);
  assert.equal((await sale(customerEdit,owner)).status,409);
  const customerList=await(await sale({action:"customers-list"},owner)).json();
  const savedCustomer=customerList.customers.find(row=>row.id===customerEdit.id);
  assert.equal(savedCustomer.points,5);
  assert.equal((await sale({action:"customers-remove",id:savedCustomer.id,revision:savedCustomer.revision},owner)).status,200);
  assert.equal((await db.query("select count(*)::int n from kasa_private.retired_customers where id=$1",[savedCustomer.id])).rows[0].n,1);
  console.log("OK: /sklep → /kasa, sesja /skaner, panel /admin, sprzedaż, BankSawrk z utratą odpowiedzi i awarią zapisu, zwrot, skaner, raporty, płace i trwałe wypłaty, nadgodziny i import katalogu, klienci, cron, CSRF i blokada banku");
} finally {
  server.close();
  await db.close();
}
