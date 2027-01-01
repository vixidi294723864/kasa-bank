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
for (const migration of ["kasa-pin", "kasa-pin-management", "kasa-pin-work", "kasa-pin-sale", "kasa-pin-pay", "kasa-pin-catalog", "kasa-pin-promotions", "kasa-pin-bank-checkout", "kasa-pin-payout"]) await db.exec(sql(migration));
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
const rotatedPin = "b".repeat(64);
assert.equal(await q("select kasa_pin_issue('owner-session','seller',$1,true) as result", [rotatedPin]), true);
assert.equal(await q("select role as result from kasa_pin_session('seller-session')"), undefined);
assert.equal(await q("select kasa_pin_login('seller','shop',$1,'old-pin') as result", [pin]), "denied");
assert.equal(await q("select kasa_pin_login('seller','shop',$1,'seller-session') as result", [rotatedPin]), "ok");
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
// Promotions, coupons and automation settings: store lock, role, store scope and conflict checks.
const promoWork = await q("select kasa_pin_work_read('owner-session') as result");
const promo = { id:"promo-test", name:"Promocja testowa", kind:"cart", active:true, mode:"always", min_qty:1, extra_qty:1, threshold:0, scope:"all", discount_type:"percent", value:10, source:"manual" };
const promoWrite = (token, work, data, before = null) =>
  q("select kasa_pin_promotion_write($1,$2,$3,$4,$5) as result", [token, work, "promo-test", before, data === null ? null : JSON.stringify(data)]);
const autoPromo = { ...promo, id:"auto-test", source:"auto", auto_day:"2026-12-31" };
assert.equal(await q("select kasa_pin_login('seller','shop',$1,'manager-session') as result", [pin]), "ok");
const managerWork = await q("select kasa_pin_work_read('manager-session') as result");
assert.equal(await promoWrite("manager-session", managerWork, autoPromo), "denied");
assert.equal(await promoWrite("manager-session", managerWork, promo), "ok");
const savedPromo = await q("select to_jsonb(p) as result from promotions p where id='promo-test'");
assert.equal(savedPromo.store_id, "shop");
assert.equal(Number(savedPromo.value), 10);
await db.exec("insert into kasa_private.bank_checkouts(operation_id,store_id,staff_id,digest,amount,payload) values ('33333333-4444-4555-8666-777777777777','shop','owner','fixture',100,'{}')");
assert.equal(await promoWrite("owner-session", promoWork, { ...promo, value: 15 }, savedPromo), "conflict");
assert.equal(await q("select kasa_pin_coupon_write('owner-session',$1,'kup-test',null,$2) as result", [promoWork, JSON.stringify({ id:"kup-test", customer_id:"customer-test", name:"Kupon testowy", type:"percent", value:5, product_id:null, min_qty:1, extra_qty:1, status:"active", source:"manual", auto_day:null, expires_at:null })]), "conflict");
assert.equal(await q("select kasa_pin_setting_write('owner-session',$1,'coupon_settings',null,$2) as result", [promoWork, JSON.stringify({ enabled: true })]), "conflict");
await db.exec("update kasa_private.bank_checkouts set status='cancelled' where operation_id='33333333-4444-4555-8666-777777777777'");
assert.equal(await promoWrite("owner-session", promoWork, { ...promo, value: 15 }, savedPromo), "ok");
assert.equal(Number(await q("select value as result from promotions where id='promo-test'")), 15);
assert.ok((await q("select kasa_pin_promotions_read('manager-session') as result"))?.promotions?.some((p) => p.id === "promo-test"));
await db.exec("insert into customers(id,store_id,first_name,last_name,number,points) values('customer-test','shop','Test','Klient','12345',0)");
const coupon = { id:"kup-test", customer_id:"customer-test", name:"Kupon testowy", type:"percent", value:5, product_id:null, min_qty:1, extra_qty:1, status:"active", source:"manual", auto_day:null, expires_at:null };
assert.equal(await q("select kasa_pin_coupon_write('owner-session',$1,'kup-test',null,$2) as result", [promoWork, JSON.stringify(coupon)]), "ok");
assert.equal(await q("select store_id as result from coupons where id='kup-test'"), "shop");
assert.equal(await q("select kasa_pin_coupon_write('manager-session',$1,'kup-test',null,$2) as result", [managerWork, JSON.stringify(coupon)]), "denied");
const savedCoupon = await q("select to_jsonb(c) as result from coupons c where id='kup-test'");
assert.equal(await q("select kasa_pin_coupon_write('owner-session',$1,'kup-test',$2,$3) as result", [promoWork, savedCoupon, JSON.stringify({ ...coupon, status:"cancelled" })]), "ok");
assert.equal(await q("select status as result from coupons where id='kup-test'"), "cancelled");
assert.equal(await q("select kasa_pin_setting_write('owner-session',$1,'coupon_settings',null,$2) as result", [promoWork, JSON.stringify({ enabled: true })]), "ok");
assert.equal(await q("select kasa_pin_setting_write('manager-session',$1,'coupon_settings',null,$2) as result", [managerWork, JSON.stringify({ enabled: true })]), "denied");
assert.equal(await q("select kasa_pin_promotions_read('owner-session')->'promotions'->0->>'id' as result"), "promo-test");
assert.equal(await q("select kasa_pin_logout('manager-session')"), undefined);
await db.exec("select kasa_pin_logout('owner-session')");
assert.equal(await q("select role as result from kasa_pin_session('owner-session')"), undefined);
for (let i = 0; i < 35; i++) await q("select kasa_pin_login('missing','shop','bad','x') as result");
assert.equal(await q("select kasa_pin_login('owner','shop',$1,'limited-owner') as result", [pin]), "limited");
await db.close();
console.log("OK: kopia i odtworzenie 15 tabel, role, limity i unieważnianie sesji");
