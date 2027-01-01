import "server-only";
import type {Backend} from "./backend";
import type {Promotion,Coupon} from "./types";
import {randomUUID} from "node:crypto";
import {rpc} from "./kasa-pin-server";
import {kasaBankEndpoint} from "./kasa-bank-server";
import {runAutomationForStore} from "./automation-run";
import {productFromRow,categoryFromRow,customerFromRow,couponFromRow,promotionFromRow,couponToRow,promotionToRow} from "./supabase-backend";

type Row=Record<string,unknown>;
type Snapshot={ products:Row[];categories:Row[];customers:Row[];promotions:Row[];coupons:Row[];settings:Record<string,unknown> };

export async function runPrivateAutomation(now=new Date()){
  const ids=await rpc<string[]>("kasa_pin_cron_stores");
  let changed=0;
  let conflicts=0;
  for(const store of ids){
    const snapshot=await rpc<Snapshot|null>("kasa_pin_cron_read",{p_store:store});
    if(!snapshot){conflicts++;continue;}
    const promotions:Promotion[]=[];
    const coupons:Coupon[]=[];
    const settings:Record<string,unknown>={};
    const backend={
      listProducts:async()=>snapshot.products.map(productFromRow),
      listCategories:async()=>snapshot.categories.map(categoryFromRow),
      listCustomers:async()=>snapshot.customers.map(customerFromRow),
      listPromotions:async()=>snapshot.promotions.map(promotionFromRow),
      listCoupons:async()=>snapshot.coupons.map(couponFromRow),
      getSetting:async(_store:string,key:string)=>snapshot.settings[key]??null,
      savePromotion:async(row:Promotion)=>{promotions.push(row);},
      saveCoupons:async(rows:Coupon[])=>{coupons.push(...rows);},
      saveSetting:async(_store:string,key:string,value:unknown)=>{settings[key]=value;},
    } as Pick<Backend,"listProducts"|"listCategories"|"listCustomers"|"listPromotions"|"listCoupons"|"getSetting"|"savePromotion"|"saveCoupons"|"saveSetting"> as Backend;
    await runAutomationForStore(backend,store,now);
    if(!promotions.length&&!coupons.length&&!Object.keys(settings).length)continue;
    const ok=await rpc<boolean>("kasa_pin_cron_commit",{
      p_store:store,p_before:snapshot,p_promos:promotions.map(p=>({...promotionToRow(p),created_at:now.toISOString()})),p_coupons:coupons.map(couponToRow),p_settings:settings,
    });
    if(ok)changed++;else conflicts++;
  }
  let cash = "skipped";
  try {
    const {url,key} = kasaBankEndpoint("cash-settlement");
    const response = await fetch(url, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: {"Content-Type":"application/json","x-bank-key":key,"idempotency-key":randomUUID()},
      body: "{}",
    });
    const result = await response.json().catch(() => null);
    cash = response.ok && result?.ok ? `ok:${result.created ?? 0}` : "error";
  } catch {
    cash = "unavailable";
  }
  return {checked:ids.length,changed,conflicts,cash};
}
