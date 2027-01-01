// Run in a temporary npm directory with the local-only runner in scripts/bank-security-local.sh.
const { chromium } = require("playwright-core"),
  assert = require("node:assert/strict");
let state,
  revision,
  staff = [],
  failed = [],
  writes = 0,
  gate,
  arrivals = 0,
  db,
  operatorCookie;
const mock = require("node:http")
  .createServer(async (req, res) => {
    try {
      if (req.headers.apikey !== "test-only") {
        res.statusCode = 403;
        return res.end();
      }
      if (req.url.includes("/rpc/bank_")) {
        const fn = req.url.includes("_payment_")
          ? "bank_payment_allowed"
          : "bank_login_allowed";
        return res.end(
          JSON.stringify(
            (await db.query("select " + fn + "() as allowed")).rows[0].allowed,
          ),
        );
      }
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,apikey,Prefer",
      );
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
      if (req.method === "OPTIONS") return res.end();
      const table = req.url.split("?")[0].split("/").pop();
      if (req.method === "POST" || req.method === "PATCH") {
        assert.equal(table, "bank_records");
        let body = "";
        for await (const chunk of req) body += chunk;
        const payload = JSON.parse(body),
          params = new URL(req.url, "http://127.0.0.1").searchParams;
        const prev = params.get("updated_at");
        if (gate && req.method === "PATCH") {
          arrivals++;
          if (arrivals === 2) gate.release();
          await gate.promise;
        }
        const result =
          req.method === "POST"
            ? await db.query(
                "insert into bank_records(id,data,updated_at) values('demo',$1,$2) on conflict do nothing returning id",
                [JSON.stringify(payload.data), payload.updated_at],
              )
            : await db.query(
                "update bank_records set data=$1,updated_at=$2 where id='demo' and updated_at=$3 returning id",
                [
                  JSON.stringify(payload.data),
                  payload.updated_at,
                  prev.slice(3),
                ],
              );
        if (result.rows.length) {
          state = payload.data;
          revision = payload.updated_at;
          writes++;
        }
        return res.end(JSON.stringify(result.rows));
      }
      if (table === "bank_records")
        return res.end(
          JSON.stringify(
            (await db.query("select data,updated_at::text from bank_records"))
              .rows,
          ),
        );
      res.end(
        JSON.stringify(
          {
            staff,
            stores: [{ id: "s", name: "Test Shop" }],
            receipts: [
              { id: "r", created_at: new Date().toISOString(), total: 12300 },
            ],
          }[table],
        ),
      );
    } catch (err) {
      console.error("Local mock error", err.message);
      res.statusCode = 500;
      res.end();
    }
  })
  .listen(4299, "127.0.0.1");
(async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  db = new PGlite();
  const fs = require("node:fs");
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls",
  );
  await db.exec(fs.readFileSync(process.env.AUDIT_REPO + "/supabase/schema.sql", "utf8").split("insert into admins")[0]);
  for (const name of ["bank", "bank-cutover"])
    await db.exec(
      fs.readFileSync(
        process.env.AUDIT_REPO + "/supabase/" + name + ".sql",
        "utf8",
      ),
    );
  let browser = await chromium.launch({
    executablePath: await (
      await import("@sparticuz/chromium")
    ).default.executablePath(),
    args: (await import("@sparticuz/chromium")).default.args.filter(
      (x) => !x.includes("disable-web-security"),
    ),
  });
  let p = await browser.newPage({ viewport: { width: 375, height: 815 } });
  p.setDefaultTimeout(5500);
  await p.route(/^https?:\/\/(?!127\.0\.0\.1:4300\/)/, (route) => {
    failed.push("external");
    return route.abort();
  });
  p.on("pageerror", (err) => failed.push(err.message));
  const btn = (name) =>
      p.getByRole("button", { name, exact: typeof name === "string" }),
    click = (name) => btn(name).click();
  const fill = (label, x) =>
    p.getByLabel(label, { exact: typeof label === "string" }).fill(String(x));
  const send = async (name) => {
    await click(name);
    const el = p.locator("[role=status]");
    await el.waitFor();
    if (await el.locator(".bg-red-50").count())
      throw Error(await el.innerText());
    await click("Zamknij");
    console.log("OK", name);
    await check();
  };
  const check = async () => {
    if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      failed.push(
        "overflow " +
          (await p.evaluate(() =>
            Array.from(document.querySelectorAll("*"))
              .filter((x) => x.getBoundingClientRect().right > innerWidth)
              .slice(0, 4)
              .map((x) => x.outerHTML.slice(0, 90)),
          )),
      );
  };
  const login = async (role, pin) => {
    await click(role);
    if (pin) await fill(/PIN (klienta|pracownika)/, pin);
    else {
      await fill("Login", "admin");
      await fill("Hasło", process.env.BANK_ADMIN_PASSWORD);
    }
    await click("Zaloguj się");
    await btn("Wyloguj").waitFor();
    await check();
  };
  const url = "http://127.0.0.1:4300";
  const bridge = "http://127.0.0.1:4301/api/bank/";
  const headers = () => ({
    cookie: operatorCookie,
    "x-bank-request": "1",
    Origin: "http://127.0.0.1:4301",
    "idempotency-key": crypto.randomUUID(),
    "Content-Type": "application/json",
  });
  const api = async (action, body) => {
    const r = await fetch(bridge + action, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
    });
    const out = await r.json();
    assert.ok(out.ok, out.error);
    console.log("API", action);
    return out;
  };
  try {
    const sign = await fetch(bridge + "session", {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:4301",
        "Content-Type": "application/json",
        "x-bank-request": "1",
      },
      body: JSON.stringify({ code: process.env.TEST_OPERATOR }),
    });
    assert.equal(sign.status, 200);
    assert.match(sign.headers.get("set-cookie"), /HttpOnly/i);
    assert.match(sign.headers.get("set-cookie"), /SameSite=strict/i);
    operatorCookie = sign.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (
        await fetch(bridge + "taxes", {
          headers: { "x-bank-request": "1", cookie: operatorCookie + "x" },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await fetch(bridge + "payouts", {
          method: "POST",
          headers: { ...headers(), Origin: "https://example.invalid" },
          body: "{}",
        })
      ).status,
      403,
    );
    await p.goto(url);
    await login(/^Administrator/);
    assert.equal(state.clients.length, 0);
    staff = [
      { id: "o", name: "Test Owner", role: "owner", store_id: "s" },
      { id: "x", name: "Test Seller", role: "seller", store_id: "s" },
    ];
    await click("Odśwież dane");
    await p
      .getByText("Oczekiwanie na właściciela sklepu")
      .waitFor({ state: "detached" });
    assert.equal(state.clients.length, 2);
    const owner = state.clients.find((c) => c.kasaStaffId === "o");
    const adminPost = async (body) =>
      p.request.post(url + "/api/bank", {
        headers: { Origin: url },
        data: body,
      });
    assert.equal(
      (
        await adminPost({
          action: "run",
          id: crypto.randomUUID(),
          command: {
            name: "updateClient",
            input: {
              clientId: owner.id,
              pin: "7914",
              password: "SyntheticPassword-67",
            },
          },
        })
      ).status(),
      200,
    );
    assert.match(state.clients.find((c) => c.id === owner.id).pin, /^pin1:/);
    assert.match(
      state.clients.find((c) => c.id === owner.id).password,
      /^scrypt1:/,
    );
    await click("Zegar");
    await p.getByLabel("Tempo").selectOption("0");
    await send("Ustaw tempo");
    await click(/^Wynagrodzenia pracowników banku/);
    await fill("Imię i nazwisko", "Test Manager");
    await fill("PIN (4 cyfry)", "8787");
    await p.getByLabel("Rola").selectOption("manager");
    await send("Dodaj pracownika");
    await click("Wyloguj");
    await login(/^Menedżer/, "8787");
    await click("Obsługa placówki");
    await click("Wpłata / wypłata gotówkowa");
    await fill("Kwota (zł)", 4000);
    await send("Zarejestruj operację");
    let client = state.clients[0],
      acc = state.accounts.find((a) => a.ownerId === client.id),
      shop = state.accounts.find((a) => a.ownerType === "store");
    assert.equal(acc.balance, 400000);
    await p.getByLabel("Konto klienta").selectOption(shop.id);
    await fill("Kwota (zł)", 500);
    await send("Zarejestruj operację");
    await click("Wnioski kredytowe");
    for (let [k, v] of Object.entries({
      amount: 1200,
      purpose: "Test kredytu",
      income: 6500,
      age: 30,
      years: 5,
      rate: 7.5,
    }))
      await p.locator("[name=" + k + "]").fill(String(v));
    await send("Złóż wniosek");
    await click(/^Decyzje kredytowe/);
    await fill("Końcowe oprocentowanie (%)", "6.25");
    await p.getByText(/Spłacalność/).waitFor();
    await send("Zatwierdź");
    assert.equal(state.loans[0].ratePercent, 6.25);
    await click("Wyloguj");
    await login(/^Klient/, "7914");
    await click("Kredyty");
    await fill("Kapitał (zł)", 10);
    await send("Spłać część kapitału");
    const post = async (body) =>
      p.request.post(url + "/api/bank", {
        headers: { Origin: url },
        data: body,
      });
    const filtered = await (await post({ action: "refresh" })).json();
    assert.equal(filtered.state.clients.length, 1);
    assert.ok(
      !/"(pin|password|operations|admin)":/.test(JSON.stringify(filtered)),
    );
    for (const command of [
      { name: "setClockSpeed", input: 0 },
      {
        name: "transfer",
        input: { fromAccountId: "acc_bank", toNumber: acc.number, amount: 100 },
      },
      { name: "createBankEmployee", input: { role: "manager" } },
    ]) {
      assert.equal(
        (
          await post({ action: "run", id: crypto.randomUUID(), command })
        ).status(),
        403,
      );
    }
    console.log("filtered view / authorization OK");
    const debt = () =>
      state.loans[0].installments
        .filter((i) => i.status !== "paid")
        .reduce((v, i) => v + i.principal, 0);
    assert.equal(debt(), 119000);
    let part = state.loans[0].installments[2].principal;
    await p.locator("[name=no]").nth(2).check();
    await send("Spłać wybrane raty");
    assert.equal(debt(), 119000 - part);
    await send("Spłać cały kapitał");
    assert.equal(debt(), 0);
    await click("Konta i karty");
    await fill("PIN (4 cyfry)", "4444");
    await send("Utwórz kartę");
    await api("pay", {
      method: "card",
      barcode: state.cards[0].barcode,
      pin: "4444",
      amount: 6000,
    });
    await click("Płatność kodem");
    await fill("Kwota płatności (zł)", 20);
    await send("Wygeneruj kod");
    await api("pay", {
      method: "code",
      code: state.codes[0].code,
      pin: "7914",
      amount: 2000,
    });
    assert.equal(
      (
        await api("payouts", {
          period: "2026-12",
          items: [{ staffId: "x", name: "Test Seller", amount: 2500 }],
        })
      ).order.status,
      "paid",
    );
    await api("taxes", { period: "2026-12", kind: "PIT", amount: 1000 });
    await click("Wyloguj");
    await login(/^Firma/, "7914");
    await click("Faktury");
    for (let [k, v] of Object.entries({
      name: "Test Company",
      to: acc.number,
      net: 100,
      due: new Date(Date.parse(state.clock.at) + 86400000)
        .toISOString()
        .slice(0, 10),
    }))
      await p.locator("[name=" + k + "]").fill(String(v));
    await send("Dodaj fakturę");
    await send("Zapłać fakturę");
    assert.equal(state.invoices[0].status, "paid");
    await click("Przelewy");
    for (let [k, v] of Object.entries({
      title: "Test order",
      to: acc.number,
      amount: 10,
      date: new Date(Date.parse(state.clock.at) + 86400000)
        .toISOString()
        .slice(0, 10),
    }))
      await p.locator("[name=" + k + "]").fill(String(v));
    await send("Zaplanuj przelew");
    await click("Wyloguj");
    await login(/^Administrator/);
    await click("Zegar");
    await send("Przesuń zegar");
    assert.equal(state.scheduled[0].status, "done");
    assert.deepEqual(failed, []);
    assert.equal(
      (await fetch(bridge + "taxes", { headers: { "x-bank-request": "1" } }))
        .status,
      401,
    );
    const repeatHeaders = headers(),
      repeat = () =>
        fetch(bridge + "pay", {
          method: "POST",
          headers: repeatHeaders,
          body: JSON.stringify({
            method: "card",
            barcode: state.cards[0].barcode,
            amount: 100,
          }),
        });
    const old = writes;
    assert.equal((await repeat()).status, 200);
    assert.equal((await repeat()).status, 200);
    assert.equal(writes, old + 1);
    console.log("replay OK");
    let initial = writes;
    for (const action of ["ping", "payouts", "taxes"]) {
      assert.ok(
        (await (await fetch(bridge + action, { headers: headers() })).json())
          .ok,
      );
    }
    assert.equal(writes, initial);
    assert.equal(
      (await fetch(url + "/api/kasa/payouts?key=local-test")).status,
      401,
    );
    assert.equal(
      (
        await fetch(bridge + "pay", {
          method: "POST",
          headers: { ...headers(), "Sec-Fetch-Site": "cross-site" },
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(bridge + "x/payouts", { headers: headers() })).status,
      404,
    );
    assert.equal(
      (
        await fetch(bridge + "payouts", {
          method: "POST",
          headers: headers(),
          body: '{"items":[null]}',
        })
      ).status,
      400,
    );
    let release;
    const promise = new Promise((r) => (release = r));
    gate = { promise, release };
    const pos = () =>
      fetch(bridge + "pay", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          method: "card",
          barcode: state.cards[0].barcode,
          amount: 100,
        }),
      });
    const sales = await Promise.all([pos(), pos()]);
    gate = null;
    assert.deepEqual(sales.map((r) => r.status).sort(), [200, 409]);
    assert.equal(writes, initial + 1);
    assert.equal((await pos()).status, 200);
    assert.equal(writes, initial + 2);
    async function checkout(id, command, changes = {}) {
      const r = await fetch(url + "/api/kasa/checkout", {
        method: "POST",
        headers: { "x-bank-key": process.env.BANK_API_KEY, "idempotency-key": id, "Content-Type": "application/json" },
        body: JSON.stringify({ command, storeId: "s", amount: 100, method: "card", barcode: state.cards[0].barcode, ...changes }),
      });
      return { http: r.status, data: await r.json() };
    }
    const closed = crypto.randomUUID();
    assert.equal((await checkout(closed, "status")).data.status, "pending");
    assert.equal((await checkout(closed, "cancel")).data.status, "cancelled");
    assert.equal((await checkout(closed, "charge")).data.status, "cancelled");
    assert.equal((await checkout(closed, "status", { amount: 200 })).http, 403);
    assert.equal((await checkout(closed, "status", { storeId: "other" })).http, 403);
    const declined = crypto.randomUUID();
    assert.equal((await checkout(declined, "charge", { barcode: "invalid" })).data.status, "declined");
    assert.equal((await checkout(declined, "charge")).data.status, "declined");
    const failedResponse = crypto.randomUUID();
    const beforeCheckout = writes;
    await checkout(failedResponse, "charge");
    assert.equal((await checkout(failedResponse, "status")).data.status, "paid");
    assert.equal((await checkout(failedResponse, "cancel")).data.status, "paid");
    assert.equal((await checkout(failedResponse, "charge")).data.status, "paid");
    assert.equal(writes, beforeCheckout + 1);
    const race = crypto.randomUUID();
    arrivals = 0;
    const competing = new Promise((r) => (release = r));
    gate = { promise: competing, release };
    const raceResults = await Promise.all([checkout(race, "charge"), checkout(race, "cancel")]);
    gate = null;
    assert.deepEqual(raceResults.map(r => r.http).sort(), [200, 409]);
    const winner = raceResults.find(r => r.http === 200).data.status;
    assert.equal((await checkout(race, "charge")).data.status, winner);
    assert.equal((await checkout(race, "cancel")).data.status, winner);
    console.log("Checkout journal: cancellation fence, lost response, decline and CAS race OK");
    const sale = await browser.newPage({
      viewport: { width: 1180, height: 820 },
    });
    const shopURL = "http://127.0.0.1:4301";
    await sale.route(/^https?:\/\/(?!127\.0\.0\.1:4301\/)/, (r) => r.abort());
    sale.setDefaultTimeout(8000);
    const button = (name) =>
      sale.getByRole("button", { name, exact: typeof name === "string" });
    await sale.goto(shopURL + "/sklep", { waitUntil: "networkidle" });
    await sale.getByPlaceholder("np. demo").fill("demo");
    await sale.getByPlaceholder("••••••••").fill("sklep123");
    await button(/Zaloguj się/).click();
    await button(/Anna Kowalska/)
      .click()
      .catch(async (e) => {
        console.log(await sale.locator("body").innerText());
        throw e;
      });
    for (let i = 0; i < 4; i++) await button("0").click();
    await button("Zmiana").click();
    await button("Otwórz zmianę").click();
    await button("Otwórz zmianę").waitFor({ state: "hidden" });
    await button("Sprzedaż").click();
    let sessions = 0,
      dropped = false;
    sale.on("request", (r) => {
      if (r.url().endsWith("/api/bank/session")) sessions++;
    });
    await sale.route("**/api/bank/pay", async (route) => {
      if (dropped) return route.continue();
      const response = await route.fetch();
      if (response.status() !== 200) return route.fulfill({ response });
      dropped = true;
      await route.abort("failed");
    });
    for (let i = 0; i < 2; i++) {
      await sale.locator("main section .grid button").first().click();
      await button(/Do płatności/).click();
      await button(/Zapłać przez BankSawrk/).click();
      await sale
        .getByPlaceholder("Numer karty lub kod kreskowy")
        .fill(state.cards[0].barcode);
      const before = writes;
      await button(/Zapłać przez bank [0-9]/i).click();
      if (i === 0) {
        await sale
          .getByLabel("Kod operatora BankSawrk")
          .fill(process.env.TEST_OPERATOR);
        await button("Potwierdź").click();
      }
      await sale.getByText("Zapłacono! Paragon gotowy").waitFor();
      assert.equal(writes, before + 1);
      await sale
        .getByRole("dialog")
        .getByRole("button", { name: "Gotowe" })
        .click();
    }
    assert.ok(dropped);
    assert.equal(sessions, 1);
    await sale.close();
    console.log(
      "POS: signed operator session reused; dropped response replayed once; two receipts OK",
    );
    console.log("CAS / bridge OK");
    console.log("PASS");
  } catch (e) {
    console.error(
      e.message,
      failed.slice(0, 2),
      (await p.locator("body").innerText()).slice(0, 440),
    );
    process.exitCode = 1;
  } finally {
    await browser.close();
    mock.close();
    await db.close();
  }
})();
