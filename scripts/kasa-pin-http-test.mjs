import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { PGlite } from "@electric-sql/pglite";
const origin="http://127.0.0.1:4310";
const db=new PGlite();
await db.exec("create role anon;create role authenticated;create role service_role bypassrls");
await db.exec(fs.readFileSync("supabase/schema.sql","utf8").split("insert into admins")[0]);
await db.exec("insert into stores(id,name,login,password_hash) values('s','Shop','shop','legacy');insert into staff(id,store_id,name,role,pin_hash) values('o','s','Owner','owner','legacy'),('p','s','Seller','seller','legacy')");
await db.exec(fs.readFileSync("supabase/kasa-pin.sql","utf8"));
let forwarded=0;
const server=http.createServer(async(req,res)=>{
  res.setHeader("Content-Type","application/json");
  try {
    if(req.url==="/api/kasa/pay"){
      assert.equal(req.headers["x-bank-key"],process.env.BANK_API_KEY);
      forwarded++;return res.end('{"ok":true}');
    }
    assert.equal(req.headers.apikey,process.env.KASA_SUPABASE_SERVICE_KEY);
    if(req.url.startsWith("/rest/v1/staff?"))return res.end(JSON.stringify((await db.query("select id,name,role from staff where store_id='s'")).rows));
    const fn=req.url.split("/").at(-1);
    assert.match(fn,/^kasa_pin_(ready|bootstrap|login|session|logout|issue)$/);
    let raw="";for await(const chunk of req)raw+=chunk;
    const params=JSON.parse(raw||"{}");
    const args=Object.entries(params);
    for(const [key] of args)assert.match(key,/^p_[a-z]+$/);
    const query="select "+(fn==="kasa_pin_session"?"* from ":"")+fn+"("+args.map(([key],i)=>key+" => $"+(i+1)).join(",")+")"+(fn==="kasa_pin_session"?"":" as result");
    const {rows}=await db.query(query,args.map(([,value])=>value));
    res.end(JSON.stringify(fn==="kasa_pin_session"?rows:rows[0].result));
  } catch(error) {console.error(error.message);res.statusCode=500;res.end("{}");}
});
server.listen(4311,"127.0.0.1");
const post=(path,payload,cookie="",source=origin)=>fetch(origin+path,{method:"POST",headers:{Origin:source,Cookie:cookie,"x-bank-request":"1","Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(payload)});
const auth=(body,cookie)=>post("/api/kasa-auth",body,cookie);
try {
  assert.equal((await auth({action:"bootstrap",secret:process.env.KASA_BOOTSTRAP_SECRET,pin:"8231"})).status,200);
  const login=await auth({action:"login",store:"s",staff:"o",pin:"8231"});
  assert.equal(login.status,200);
  assert.match(login.headers.get("set-cookie"),/HttpOnly; SameSite=strict/i);
  const owner=login.headers.get("set-cookie").split(";")[0];
  const profile=await(await auth({action:"profile"},owner)).json();
  assert.deepEqual(profile.person,{staff_id:"o",store_id:"s",role:"owner"});
  assert.ok(!JSON.stringify(profile).includes("pin_hash"));
  assert.equal((await post("/api/bank/pay",{},owner)).status,503);
  assert.equal(forwarded,0);
  await db.exec("revoke all on all tables in schema public from anon,authenticated");
  assert.equal((await auth({action:"issue",staff:"p",pin:"8151",active:true},owner)).status,200);
  const sellerLogin=await auth({action:"login",store:"s",staff:"p",pin:"8151"});
  const seller=sellerLogin.headers.get("set-cookie").split(";")[0];
  assert.equal((await post("/api/bank/payouts",{},seller)).status,403);
  assert.equal((await post("/api/bank/pay",{},seller,"https://example.invalid")).status,403);
  assert.equal((await post("/api/bank/pay",{},seller)).status,200);
  assert.equal(forwarded,1);
  assert.equal((await auth({action:"logout"},seller)).status,200);
  assert.equal((await post("/api/bank/pay",{},seller)).status,401);
  console.log("OK: HTTP sesja PIN, bank bez kodu operatora, CSRF, zakres roli i bramka dostępu");
} finally {server.close();await db.close();}
