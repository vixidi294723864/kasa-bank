import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
await db.exec(
  'create role anon;create role authenticated;create role service_role bypassrls;create table bank_records(id text primary key,data jsonb,updated_at timestamptz default now());grant all on bank_records to anon,authenticated;insert into bank_records values(\'demo\',\'{"accounts":[{"balance":1234}],"txs":[{}],"kasaLinks":[{}]}\',now())',
);
const sql = (name) => fs.readFileSync("supabase/" + name + ".sql", "utf8");
const before = await db.query("select data from bank_records");
await db.exec(sql("bank-cutover"));
assert.deepEqual(
  (await db.query("select data from bank_records")).rows,
  before.rows,
);
const batch = (
  await db.query("select batch::text as id from bank_private.snapshots")
).rows[0].id;
await db.exec("set bank.restore_batch='" + batch + "'");
console.log((await db.exec(sql("bank-restore-check"))).at(-2).rows);
for (const role of ["anon", "authenticated"]) {
  await db.exec("set role " + role);
  for (const q of [
    "select * from bank_records",
    "insert into bank_records(id,data) values(null,null)",
    "delete from bank_records where false",
    "update bank_records set data=data where false",
    "select * from bank_private.snapshots",
    "select bank_login_allowed()",
  ])
    await assert.rejects(db.exec(q), /permission denied/);
  await db.exec("reset role");
}
await db.exec("set role service_role");
for (let i = 0; i < 13; i++)
  assert.equal(
    (await db.query("select bank_login_allowed() as allowed")).rows[0].allowed,
    i < 12,
  );
await db.exec(
  "select id from bank_records;update bank_records set data=data where false",
);
console.log("SQL OK");
await db.close();
