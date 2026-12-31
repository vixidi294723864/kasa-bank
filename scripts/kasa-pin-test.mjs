import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = (name) => fs.readFileSync("supabase/" + name + ".sql", "utf8");
await db.exec("create role anon; create role authenticated; create role service_role bypassrls");
await db.exec(sql("schema").split("insert into admins")[0]);
await db.exec(`
insert into stores(id,name,login,password_hash) values
 ('shop','Syntetyczny','shop','legacy'),('other','Inny','other','legacy');
insert into staff(id,store_id,name,role,pin_hash) values
 ('owner','shop','Właściciel','owner','legacy'),
 ('seller','shop','Kasjer','seller','legacy'),('other-owner','other','Właściciel 2','owner','legacy');
`);
for (const migration of ["kasa-pin", "kasa-pin-management", "kasa-pin-work", "kasa-pin-sale", "kasa-pin-pay", "kasa-pin-catalog", "kasa-pin-bank-checkout", "kasa-pin-payout"]) await db.exec(sql(migration));
const q = async (query, args = []) => (await db.query(query, args)).rows[0]?.result;
const pin = "a".repeat(64);
assert.equal(await q("select kasa_pin_ready() as result"), false);
await db.exec(sql("kasa-pin-backup"));
const batch = await q("select max(batch)::text as result from kasa_private.backups");
await db.exec("set kasa.restore_batch='" + batch + "'");
const restoration = await db.exec(sql("kasa-pin-restore-check"));
assert.equal(restoration.at(-2).rows[0].verified_tables, 15);
await db.exec("set role anon");
await assert.rejects(db.exec("select * from kasa_private.people"), /permission denied/);
await assert.rejects(db.exec("select kasa_pin_ready()"), /permission denied/);
await db.exec("reset role");
assert.equal(await q("select kasa_pin_bootstrap('owner',$1) as result", [pin]), true);
assert.equal(await q("select kasa_pin_bootstrap('owner',$1) as result", [pin]), false);
assert.equal(await q("select kasa_pin_login('owner','shop','legacy','bad') as result"), "denied");
assert.equal(await q("select kasa_pin_login('owner','shop',$1,'owner-session') as result", [pin]), "ok");
assert.equal(await q("select kasa_pin_issue('owner-session','seller',$1,true) as result", [pin]), false);
await db.exec("grant select(name) on public.staff to authenticated");
await db.exec("update stores set name='changed' where id='shop'");
await assert.rejects(db.exec(sql("kasa-pin-cutover")), /zmieniły się od wykonania kopii/);
await db.exec("rollback");
assert.equal(await q("select kasa_pin_ready() as result"),false);
await db.exec("update stores set name='Syntetyczny' where id='shop'");
await db.exec(sql("kasa-pin-cutover"));
assert.equal(await q("select kasa_pin_ready() as result"), true);
await db.exec("set role authenticated");
await assert.rejects(db.exec("select name from public.staff"), /permission denied/);
await db.exec("reset role");
await db.exec("set role service_role");
await db.exec("select id,name from public.staff; select id,points from public.customers");
await db.exec("reset role");
assert.equal(await q("select kasa_pin_issue('owner-session','other-owner',$1,true) as result", [pin]), false);
assert.equal(await q("select kasa_pin_issue('owner-session','seller',$1,true) as result", [pin]), true);
assert.equal(await q("select kasa_pin_login('seller','other',$1,'wrong-shop') as result", [pin]), "denied");
for (let i = 0; i < 5; i++)
  assert.equal(await q("select kasa_pin_login('seller','shop','bad','rejected') as result"), "denied");
assert.equal(await q("select kasa_pin_login('seller','shop',$1,'limited') as result", [pin]), "limited");
assert.equal(await q("select kasa_pin_issue('owner-session','seller',$1,true) as result", [pin]), true);
assert.equal(await q("select kasa_pin_login('seller','shop',$1,'seller-session') as result", [pin]), "ok");
assert.equal(await q("select role as result from kasa_pin_session('seller-session')"), "seller");
assert.equal(await q("select kasa_pin_issue('seller-session','owner',$1,true) as result", [pin]), false);
await db.exec("update staff set role='manager' where id='seller'");
assert.equal(await q("select role as result from kasa_pin_session('seller-session')"), undefined);
assert.equal(await q("select kasa_pin_issue('owner-session','seller',$1,true) as result", [pin]), false);
await db.exec("update staff set role='seller' where id='seller'");
assert.equal(await q("select role as result from kasa_pin_session('seller-session')"), undefined);
await db.exec("update stores set blocked=true where id='shop';update stores set blocked=false where id='shop'");
assert.equal(await q("select role as result from kasa_pin_session('owner-session')"), undefined);
assert.equal(await q("select kasa_pin_login('owner','shop',$1,'owner-session') as result", [pin]), "ok");
assert.equal(await q("select kasa_pin_issue('owner-session','seller',$1,false) as result", [pin]), true);
assert.equal(await q("select role as result from kasa_pin_session('seller-session')"), undefined);
assert.equal(
  await q("select kasa_pin_manage_staff('owner-session','seller','Kasjer','manager',$1,true,false) as result", [pin]),
  true,
);
assert.equal(await q("select role as result from kasa_pin_session('seller-session')"), undefined);
assert.equal(
  await q("select kasa_pin_manage_staff('owner-session','other-owner','Inny','manager',$1,true,false) as result", [
    pin,
  ]),
  false,
);
assert.equal(
  await q("select kasa_pin_store_settings('owner-session','Sklep po zmianie','Adres',7,80) as result"),
  true,
);
const snapshot = await q("select kasa_pin_work_read('owner-session') as result");
const shift = {
  id: "only-open",
  store_id: "shop",
  opened_at: new Date().toISOString(),
  opened_by_id: "owner",
  opened_by_name: "Właściciel",
  work: [],
};
assert.equal(await q("select kasa_pin_work_save('owner-session',$1,$2) as result", [snapshot, shift]), "ok");
assert.equal(
  await q("select kasa_pin_work_save('owner-session',$1,$2) as result", [snapshot, { ...shift, id: "concurrent" }]),
  "conflict",
);
// Catalog must not modify the quote while the same shop has a pending bank checkout.
const catalogWork = await q("select kasa_pin_work_read('owner-session') as result");
const catalogRows = [{id:"discount-test",name:"Rabat testowy",type:"percent",value:5}];
const catalogWrite = () => q("select kasa_pin_catalog_write('owner-session',$1,'discounts',$2) as result",
  [catalogWork, JSON.stringify(catalogRows)]);
await db.exec("insert into kasa_private.bank_checkouts(operation_id,store_id,staff_id,digest,amount,payload) values ('11111111-2222-4333-8444-555555555555','shop','owner','fixture',100,'{}')");
assert.equal(await catalogWrite(), "conflict");
assert.equal(await q("select count(*)::int as result from discounts where id='discount-test'"),0);
await db.exec("update kasa_private.bank_checkouts set status='cancelled' where store_id='shop'");
await db.exec("insert into kasa_private.bank_checkouts(operation_id,store_id,staff_id,digest,amount,payload) values ('22222222-3333-4444-8555-666666666666','other','other-owner','fixture',100,'{}')");
assert.equal(await catalogWrite(), "ok");
assert.equal(await q("select count(*)::int as result from discounts where id='discount-test' and store_id='shop'"),1);
await db.exec("select kasa_pin_logout('owner-session')");
assert.equal(await q("select role as result from kasa_pin_session('owner-session')"), undefined);
for (let i = 0; i < 35; i++) await q("select kasa_pin_login('missing','shop','bad','x') as result");
assert.equal(await q("select kasa_pin_login('owner','shop',$1,'limited-owner') as result", [pin]), "limited");
await db.close();
console.log("OK: kopia i odtworzenie 15 tabel, role, limity i unieważnianie sesji");
