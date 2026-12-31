import "server-only";
import { createHash } from "node:crypto";
import { kasaDb, rpc } from "./kasa-pin-server";
import { workFromSnapshot, type WorkSnapshot } from "./kasa-work-server";
import {
  categoryFromRow, productFromRow, discountFromRow, promotionFromRow, couponFromRow,
  customerFromRow, receiptFromRow, receiptToRow, refundFromRow, refundToRow,
} from "./supabase-backend";
import { addToCart, appliedFromDiscount, computeTotals, computeReceiptRefund, discountLabel, maxUsablePoints, pointsForAmount, toReceiptItems, roundQty, type CartLine } from "./cart";
import { couponIsActive, couponToPromotion } from "./coupons";
import { round2 } from "./money";
import type { Receipt, Refund } from "./types";

type DbRow = Record<string, unknown>;
type Snapshot = {
  work: WorkSnapshot; counter:number;percent:number;categories:DbRow[];
  products:DbRow[];discounts:DbRow[];promotions:DbRow[];customer:DbRow|null;coupons:DbRow[];receipt:DbRow|null;
};
type Saved={status:"denied"|"conflict"|"ok";receipt?:DbRow;refund?:DbRow|null};
export class SaleDenied extends Error {}
export class SaleConflict extends Error {}
function valid(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message);}
const id=(value:unknown):value is string=>typeof value==="string"&&value.length>=1&&value.length<=120;
const cents=(value:unknown):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0&&value<=100_000_000;

async function read(token:string, customer:string|null=null, receipt:string|null=null){
  const snapshot=await rpc<Snapshot|null>("kasa_pin_sale_read",{p_token:token,p_customer:customer,p_receipt:receipt});
  if(!snapshot?.work || !(await workFromSnapshot(token,snapshot.work).status()).maySell)throw new SaleDenied("Sprawdź zmianę, status pracy i uprawnienia sklepu.");
  return snapshot;
}
export async function catalog(token:string){
  const s=await read(token);
  return {categories:s.categories.map(categoryFromRow), products:s.products.map(productFromRow),
    discounts:s.discounts.map(discountFromRow),pointsPercent:Number(s.percent)};
}

export async function history(token:string){
  await read(token);
  const rows=await rpc<DbRow[]>("kasa_pin_sale_history",{p_token:token});
  return {receipts:rows.map(receiptFromRow)};
}
export async function lookupCustomer(token:string,number:unknown){
  valid(typeof number==="string"&&/^\d{3,40}$/.test(number),"Wpisz numer karty klienta.");
  const s=await read(token);
  const result=await kasaDb().from("customers").select("id,store_id,first_name,last_name,number,points,created_at")
    .eq("store_id",s.work.store).eq("number",number).maybeSingle();
  if(result.error||!result.data)throw Error("Nie znaleziono klienta.");
  const snapshot=await read(token,result.data.id);
  valid(snapshot.customer,"Nie znaleziono klienta.");
  return {customer:customerFromRow(snapshot.customer),coupons:snapshot.coupons.map(couponFromRow).filter(c=>couponIsActive(c))};
}
function makeReceipt(s:Snapshot,command:Record<string,unknown>,operation:string,now:Date){
  const products=s.products.map(productFromRow);
  const customer=s.customer?customerFromRow(s.customer):null;
  if(command.customerId!=null)valid(customer,"Nie znaleziono klienta sklepu.");
  const choices=command.lines;
  valid(Array.isArray(choices)&&choices.length>0&&choices.length<=200,"Koszyk jest pusty lub za duży.");
  let lines:CartLine[]=[];
  const seen=new Set();
  for(const pick of choices){
    valid(pick&&id(pick.productId)&&!seen.has(pick.productId),"Nieprawidłowa pozycja koszyka.");
    const product=products.find(p=>p.id===pick.productId);
    valid(product&&cents(product.price),"Produkt lub jego cena uległy zmianie.");
    valid(typeof pick.qty==="number"&&pick.qty>0&&pick.qty<=999&&roundQty(pick.qty)===pick.qty&&(product.byWeight||Number.isInteger(pick.qty)),"Nieprawidłowa ilość.");
    seen.add(pick.productId);
    lines=addToCart(lines,product,pick.qty);
  }
  const discountIds=command.discountIds??[];
  valid(Array.isArray(discountIds)&&discountIds.length<=20&&discountIds.every(id)&&new Set(discountIds).size===discountIds.length,"Nieprawidłowe rabaty.");
  const discounts=s.discounts.map(discountFromRow);
  const applied=discountIds.map(value=>{const discount=discounts.find(d=>d.id===value);valid(discount,"Rabat przestał obowiązywać.");return appliedFromDiscount(discount);});
  const promos=s.promotions.map(promotionFromRow);
  const coupon=command.couponId?s.coupons.map(couponFromRow).find(c=>c.id===command.couponId):undefined;
  if(command.couponId!=null)valid(coupon&&couponIsActive(coupon,now.getTime()),"Kupon wygasł lub nie należy do klienta.");
  const totals=computeTotals(lines,applied,coupon?[...promos,couponToPromotion(coupon,products)]:promos,!!customer,now.getTime());
  const pointsCents=command.pointsCents??0;
  valid(cents(pointsCents)&&pointsCents<=Math.round(maxUsablePoints(customer?.points??0,totals.total)*100),"Za mało punktów.");
  const total=totals.total-pointsCents;
  valid(cents(total),"Nieprawidłowa kwota.");
  if(command.action==="quote")return {total};
  valid(command.expectedTotal===total,"Kwota się zmieniła. Przelicz koszyk przed zapłatą.");
  const method=command.method;
  valid(method==="cash"||method==="card","Wybierz gotówkę lub symulację terminala.");
  const cashGiven=method==="cash"?command.cashGiven:total;
  valid(cents(cashGiven)&&cashGiven>=total,"Otrzymana gotówka jest za mała.");
  valid(Number.isSafeInteger(s.counter)&&s.counter>=0&&s.counter<2147483647,"Nieprawidłowy licznik paragonów.");
  const stamp=now.toISOString();
  const number=`${String(s.counter+1).padStart(4,"0")}/${stamp.slice(5,7)}/${stamp.slice(0,4)}`;
  const earned=customer?pointsForAmount(total,Number(s.percent)):0;
  const receipt:Receipt={
    id:"rcp_"+operation,storeId:s.work.store,number,createdAt:stamp,staffId:s.work.staff,staffName:s.work.name,
    customerId:customer?.id??null,customerName:customer?`${customer.firstName} ${customer.lastName}`:null,customerNumber:customer?.number??null,
    items:toReceiptItems(totals),subtotal:totals.subtotal,discountTotal:totals.discountTotal,
    discountLabel:discountLabel([...totals.appliedPromotions,...applied],totals.discountTotal),pointsUsed:pointsCents/100,
    total,payment:method,cashGiven,change:cashGiven-total,pointsEarned:earned,refundedTotal:0,
  };
  const appliedIds=totals.appliedPromotions.map(p=>p.id);
  return {receipt:receiptToRow(receipt),promotion_ids:appliedIds.filter(x=>x!==coupon?.id),
    coupon_id:coupon&&appliedIds.includes(coupon.id)?coupon.id:null,
    points:customer?round2(customer.points-pointsCents/100+earned):null};
}
function makeRefund(s:Snapshot,command:Record<string,unknown>,operation:string,now:Date){
  valid(s.receipt,"Paragon jest niedostępny.");
  const receipt=receiptFromRow(s.receipt);
  const method=command.method;
  valid(method==="cash"||method==="points","Wybierz sposób zwrotu.");
  const customer=s.customer?customerFromRow(s.customer):null;
  if(method==="points")valid(customer,"Paragon nie ma klienta, któremu można zwrócić punkty.");
  const picks=command.picks;
  valid(picks&&typeof picks==="object"&&!Array.isArray(picks),"Podaj pozycje zwrotu.");
  const quantities:Record<number,number>={};
  for(const [key,qty] of Object.entries(picks)){
    const item=/^\d{1,4}$/.test(key)?receipt.items[Number(key)]:null;
    valid(item&&typeof qty==="number"&&qty>0&&roundQty(qty)===qty&&(item.byWeight||Number.isInteger(qty))
      && qty<=roundQty(item.qty-(item.refundedQty??0)),"Nieprawidłowa ilość zwrotu.");
    quantities[Number(key)]=qty;
  }
  const calc=computeReceiptRefund(receipt,quantities);
  valid(calc.lines.length>0&&calc.total>0&&receipt.refundedTotal+calc.total<=receipt.total,"Przekroczono kwotę zapłaconą za paragon.");
  const refund:Refund={
    id:"ref_"+operation,storeId:s.work.store,receiptId:receipt.id,receiptNumber:receipt.number,
    createdAt:now.toISOString(),staffId:s.work.staff,staffName:s.work.name,customerId:receipt.customerId,
    customerName:receipt.customerName,method, amount:calc.total,items:calc.lines.map(l=>({
      productId:l.item.productId,name:l.item.name,qty:l.qty,byWeight:l.item.byWeight,amount:l.amount,
    })),
  };
  return {receipt:receiptToRow({...receipt,refundedTotal:receipt.refundedTotal+calc.total,
    items:receipt.items.map((item,i)=>({...item,refundedQty:roundQty((item.refundedQty??0)+(quantities[i]??0))}))}),
    refund:refundToRow(refund),points:method==="points"&&customer?round2(customer.points+calc.total/100):null};
}
function projectResult(result:Saved){
  if(result.status==="conflict")throw new SaleConflict("Stan się zmienił. Ponów tę samą operację.");
  if(result.status!=="ok"||!result.receipt)throw new SaleDenied("Brak dostępu do zapisu.");
  return {receipt:receiptFromRow(result.receipt),refund:result.refund?refundFromRow(result.refund):undefined};
}
export async function sale(token:string,command:Record<string,unknown>){
  const action=command.action;
  valid(action==="quote"||action==="sale"||action==="refund","Nieznana operacja.");
  const operation=command.operation;
  if(action!=="quote")valid(typeof operation==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(operation),"Brak identyfikatora operacji.");
  const payload=JSON.stringify(command);
  const digest=createHash("sha256").update(payload).digest("hex");
  const customer=command.customerId??null;
  const receipt=action==="refund"?command.receiptId:null;
  valid((customer===null||id(customer))&&(action!=="refund"||id(receipt)),"Nieprawidłowe powiązanie.");
  if(action!=="quote"){
    const previous=await rpc<Saved|null>("kasa_pin_sale_result",{p_token:token,p_operation:operation,p_digest:digest});
    if(previous)return projectResult(previous);
  }
  const snapshot=await read(token,customer as string|null,receipt as string|null);
  const data=action==="refund"?makeRefund(snapshot,command,String(operation),new Date()):makeReceipt(snapshot,command,String(operation),new Date());
  if(action==="quote")return data;
  return projectResult(await rpc<Saved>("kasa_pin_sale_commit",{
    p_token:token,p_operation:operation,p_digest:digest,p_before:snapshot,p_data:data,p_customer:customer,p_receipt:receipt,
  }));
}
