import "server-only";
import { kasaBankEndpoint } from "./kasa-bank-server";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { kasaDb, rpc, KasaStorageError } from "./kasa-pin-server";
import { workFromSnapshot, type WorkSnapshot } from "./kasa-work-server";
import {
  categoryFromRow, productFromRow, discountFromRow, promotionFromRow, couponFromRow,
  customerFromRow, receiptFromRow, receiptToRow, refundFromRow, refundToRow,
} from "./supabase-backend";
import { addToCart, appliedFromDiscount, computeTotals, computeReceiptRefund, discountLabel, maxUsablePoints, pointsForAmount, toReceiptItems, roundQty, type CartLine } from "./cart";
import { couponIsActive, couponToPromotion } from "./coupons";
import { round2 } from "./money";
import { cartDigest, normalizeScope, requiredScopes, scopeKey, type CartSnapshot, type DiscountScope } from "./discount-approval";
import type { AppliedDiscount, Receipt, Refund } from "./types";

type DbRow = Record<string, unknown>;
type Snapshot = {
  work: WorkSnapshot; counter:number;percent:number;categories:DbRow[];
  products:DbRow[];discounts:DbRow[];promotions:DbRow[];customer:DbRow|null;coupons:DbRow[];receipt:DbRow|null;
};
type Saved={status:"denied"|"conflict"|"ok"|"approval";receipt?:DbRow;refund?:DbRow|null};
export class SaleDenied extends Error {}
export class SaleConflict extends Error {}
function valid(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message);}
const operationId=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
const id=(value:unknown):value is string=>typeof value==="string"&&value.length>=1&&value.length<=120;
const cents=(value:unknown):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0&&value<=100_000_000;
const APPROVAL_ID=/^[a-f0-9-]{36}$/i;
const DIGEST=/^[a-f0-9]{64}$/;
const CUSTOM_KEY=/^cus_[A-Za-z0-9_-]{1,80}$/;
type ApprovalPayload={id:string;scope:DiscountScope;cartDigest:string};
function parseApprovals(input:unknown):ApprovalPayload[]{
  if(input===undefined||input===null)return [];
  valid(Array.isArray(input)&&input.length<=20,"Nieprawidłowe zgody menedżera.");
  const out:ApprovalPayload[]=[];
  for(const raw of input){
    valid(raw&&typeof raw==="object"&&!Array.isArray(raw),"Nieprawidłowa zgoda menedżera.");
    const item=raw as Record<string,unknown>;
    const scope=normalizeScope(item.scope);
    valid(typeof item.id==="string"&&APPROVAL_ID.test(item.id)&&typeof item.cartDigest==="string"&&DIGEST.test(item.cartDigest)&&scope,"Nieprawidłowa zgoda menedżera.");
    out.push({id:item.id,scope,cartDigest:item.cartDigest});
  }
  return out;
}
function approvalsForScopes(scopes:DiscountScope[],digest:string,approvals:ApprovalPayload[]){
  const chosen:ApprovalPayload[]=[];
  const used=new Set<string>();
  for(const scope of scopes){
    const key=scopeKey(scope);
    const found=approvals.find(a=>!used.has(a.id)&&a.cartDigest===digest&&scopeKey(a.scope)===key);
    if(!found)throw new SaleConflict("Brak zgody menedżera na wyjątek. Potwierdź rabat PIN-em ponownie.");
    used.add(found.id);
    chosen.push(found);
  }
  return chosen;
}
async function consumeApprovals(token:string,chosen:ApprovalPayload[],digest:string){
  for(const approval of chosen){
    const result=await rpc<string>("kasa_pin_discount_consume",{p_token:token,p_approval:approval.id,p_scope:approval.scope,p_cart_digest:digest});
    if(result==="expired")throw new SaleConflict("Zgoda menedżera wygasła. Potwierdź rabat ponownie.");
    if(result==="mismatch")throw new SaleConflict("Koszyk lub rabat się zmienił. Potwierdź rabat ponownie.");
    if(result!=="ok")throw new SaleConflict("Zgoda menedżera jest nieprawidłowa lub już użyta. Potwierdź rabat ponownie.");
  }
}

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
function makeReceipt(s:Snapshot,command:Record<string,unknown>,operation:string,now:Date,bank=false){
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
  const discounts=s.discounts.map(discountFromRow);
  const allPromos=s.promotions.map(promotionFromRow);
  const promoOff=command.promoOff??[];
  valid(Array.isArray(promoOff)&&promoOff.length<=20&&promoOff.every(id)&&new Set(promoOff).size===promoOff.length,"Nieprawidłowe wyłączenie promocji.");
  for(const promoId of promoOff)valid(allPromos.some(p=>p.id===promoId),"Promocja przestała obowiązywać.");
  let applied:AppliedDiscount[]=[];
  if(command.applied!==undefined){
    valid(Array.isArray(command.applied)&&command.applied.length<=20,"Nieprawidłowe rabaty.");
    const seenKeys=new Set<string>();
    for(const raw of command.applied){
      valid(raw&&typeof raw==="object"&&!Array.isArray(raw),"Nieprawidłowe rabaty.");
      const item=raw as Record<string,unknown>;
      valid(typeof item.key==="string"&&!seenKeys.has(item.key),"Nieprawidłowe rabaty.");
      seenKeys.add(item.key);
      if(item.key.startsWith("cus_")){
        valid(CUSTOM_KEY.test(item.key)&&typeof item.name==="string"&&item.name.trim().length>=1&&item.name.length<=100,"Nieprawidłowy rabat niestandardowy.");
        const scope=normalizeScope({kind:"custom",type:item.type,value:item.value});
        valid(scope&&scope.kind==="custom","Nieprawidłowy rabat niestandardowy.");
        applied.push({key:item.key,name:item.name,type:scope.type,value:scope.value});
      }else{
        const discount=discounts.find(d=>d.id===item.key);
        valid(discount,"Rabat przestał obowiązywać.");
        applied.push(appliedFromDiscount(discount));
      }
    }
  }else{
    const discountIds=command.discountIds??[];
    valid(Array.isArray(discountIds)&&discountIds.length<=20&&discountIds.every(id)&&new Set(discountIds).size===discountIds.length,"Nieprawidłowe rabaty.");
    applied=discountIds.map(value=>{const discount=discounts.find(d=>d.id===value);valid(discount,"Rabat przestał obowiązywać.");return appliedFromDiscount(discount);});
  }
  const promos=allPromos.filter(p=>!promoOff.includes(p.id));
  const coupon=command.couponId?s.coupons.map(couponFromRow).find(c=>c.id===command.couponId):undefined;
  if(command.couponId!=null)valid(coupon&&couponIsActive(coupon,now.getTime()),"Kupon wygasł lub nie należy do klienta.");
  const totals=computeTotals(lines,applied,coupon?[...promos,couponToPromotion(coupon,products)]:promos,!!customer,now.getTime());
  const pointsCents=command.pointsCents??0;
  valid(cents(pointsCents)&&pointsCents<=Math.round(maxUsablePoints(customer?.points??0,totals.total)*100),"Za mało punktów.");
  const total=totals.total-pointsCents;
  valid(cents(total),"Nieprawidłowa kwota.");
  if(command.action==="quote")return {total};
  valid(command.expectedTotal===total,"Kwota się zmieniła. Przelicz koszyk przed zapłatą.");
  const method=bank?"card":command.method;
  valid(method==="cash"||method==="card"||method==="bank","Wybierz gotówkę lub BankSawrk.");
  const cartSnapshot:CartSnapshot={
    lines:lines.map(l=>({productId:l.productId,qty:l.qty})),
    customerId:customer?.id??null,
    applied:applied.map(a=>({key:a.key,name:a.name,type:a.type,value:a.value})),
    promoOff:[...promoOff].sort(),
  };
  const approvalDigest=cartDigest(cartSnapshot);
  const approvalScopes=requiredScopes(cartSnapshot);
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
    points:customer?round2(customer.points-pointsCents/100+earned):null,
    approvalDigest,approvalScopes};
}
function makeRefund(s:Snapshot,command:Record<string,unknown>,operation:string,now:Date){
  valid(s.receipt,"Paragon jest niedostępny.");
  const receipt=receiptFromRow(s.receipt);
  const method=command.method;
  valid(method==="cash"||method==="points"||method==="cardpay","Wybierz sposób zwrotu.");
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
  if(result.status==="approval")throw new SaleConflict("Zgoda menedżera wygasła lub koszyk się zmienił. Potwierdź rabat ponownie.");
  if(result.status==="conflict")throw new SaleConflict("Stan się zmienił. Ponów tę samą operację.");
  if(result.status!=="ok"||!result.receipt)throw new SaleDenied("Brak dostępu do zapisu.");
  return {receipt:receiptFromRow(result.receipt),refund:result.refund?refundFromRow(result.refund):undefined};
}
export async function sale(token:string,command:Record<string,unknown>){
  const action=command.action;
  valid(action==="quote"||action==="sale"||action==="refund","Nieznana operacja.");
  const operation=command.operation;
  if(action!=="quote")valid(operationId(operation),"Brak identyfikatora operacji.");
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
  const approvals=parseApprovals(command.approvals);
  const data=action==="refund"?makeRefund(snapshot,command,String(operation),new Date()):makeReceipt(snapshot,command,String(operation),new Date());
  if(action==="quote")return data;
  if(action==="sale"&&"approvalScopes" in data&&data.approvalScopes&&data.approvalDigest){
    const chosen=approvalsForScopes(data.approvalScopes,data.approvalDigest,approvals);
    if(chosen.length>0)await consumeApprovals(token,chosen,data.approvalDigest);
  }
  return projectResult(await rpc<Saved>("kasa_pin_sale_commit",{
    p_token:token,p_operation:operation,p_digest:digest,p_before:snapshot,p_data:data,p_customer:customer,p_receipt:receipt,
  }));
}

type Checkout = {
  operation: string;
  storeId: string;
  status: "pending" | "paid" | "declined" | "cancelled";
  amount: number;
  receipt: DbRow | null;
};

const checkoutRead = (token: string, operation: string | null) =>
  rpc<Checkout | null>("kasa_pin_checkout_read", { p_token: token, p_operation: operation });

type CheckoutView = {
  operation: string;
  status: Checkout["status"];
  amount: number;
  receipt: Receipt | null;
  binding?: string;
};

function checkoutResult(entry: Checkout | null): { checkout: CheckoutView | null } {
  if (!entry) return { checkout: null };
  const { operation, status, amount, receipt } = entry;
  return { checkout: { operation, status, amount, receipt: receipt ? receiptFromRow(receipt) : null } };
}

const cardpayBinding = (operation: string, loyaltyCardNumber: string) => {
  const secret = process.env.KASA_PIN_SECRET ?? process.env.BANK_API_KEY ?? "";
  valid(secret.length >= 16, "CardPay nie jest skonfigurowany.");
  return createHmac("sha256", secret).update(operation + ":" + loyaltyCardNumber).digest("hex");
};

async function bankLoyaltyLinked(loyaltyCardNumber: string) {
  const { url, key } = kasaBankEndpoint("loyalty-status");
  try {
    const response = await fetch(url, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", "x-bank-key": key, "idempotency-key": randomUUID() },
      body: JSON.stringify({ loyaltyCardNumber, storeId: process.env.KASA_BANK_STORE_ID }),
    });
    if (!response.ok) return false;
    const data = await response.json();
    return data?.ok === true && data?.linked === true;
  } catch {
    return false;
  }
}

async function bankCardpayInfo(receiptId: string) {
  const { url, key } = kasaBankEndpoint("cardpay-info");
  url.searchParams.set("receiptId", receiptId);
  try {
    const response = await fetch(url, {
      method: "GET", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { "x-bank-key": key },
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.ok === true ? data : null;
  } catch {
    return null;
  }
}

async function bankCardpayRefund(operation: string, receiptId: string, amount: number) {
  const { url, key } = kasaBankEndpoint("cardpay-refund");
  try {
    const response = await fetch(url, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json", "x-bank-key": key, "idempotency-key": operation },
      body: JSON.stringify({ receiptId, amount, title: "Zwrot CardPay w sklepie" }),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.ok === true && data?.amount === amount ? data : null;
  } catch {
    return null;
  }
}

export async function bankCheckout(token: string, body: Record<string, unknown>) {
  const { action, operation } = body;
  if (action === "checkout-open") return checkoutResult(await checkoutRead(token, null));
  valid(operationId(operation), "Brak identyfikatora operacji.");

  if (action === "checkout-reserve") {
    kasaBankEndpoint("checkout");
    const customer = body.customerId ?? null;
    valid(customer === null || id(customer), "Nieprawidłowy klient.");
    const snapshot = await read(token, customer);
    if (snapshot.work.store !== process.env.KASA_BANK_STORE_ID) throw new SaleDenied("Ten sklep nie jest połączony z BankSawrk.");
    const cardpay = body.bankMethod === "cardpay";
    let loyaltyCardNumber: string | null = null;
    if (cardpay) {
      valid(typeof body.loyaltyCardNumber === "string" && /^\d{1,40}$/.test(body.loyaltyCardNumber), "Wybierz klienta z potwierdzonym CardPay.");
      valid(snapshot.customer, "CardPay wymaga wybranego klienta.");
      const selected = customerFromRow(snapshot.customer);
      valid(selected.number === body.loyaltyCardNumber, "Karta klienta nie zgadza się z wyborem.");
      valid(await bankLoyaltyLinked(body.loyaltyCardNumber), "Klient nie ma potwierdzonego powiązania CardPay.");
      loyaltyCardNumber = body.loyaltyCardNumber;
    }
    const data = makeReceipt(snapshot, body, operation, new Date(), true);
    valid("receipt" in data && data.receipt && cents(data.receipt.total) && data.receipt.total > 0,
      "Płatność bankowa wymaga dodatniej kwoty.");
    const existing = await checkoutRead(token, operation);
    if (existing) {
      if (existing.storeId !== snapshot.work.store || existing.amount !== Number(data.receipt.total))
        throw new SaleConflict("Zlecenie płatności już istnieje z inną kwotą.");
      const out = checkoutResult(existing);
      if (loyaltyCardNumber && out.checkout) out.checkout.binding = cardpayBinding(String(operation), loyaltyCardNumber);
      return out;
    }
    const approvals = parseApprovals(body.approvals);
    if ("approvalScopes" in data && data.approvalScopes && data.approvalDigest) {
      const chosen = approvalsForScopes(data.approvalScopes, data.approvalDigest, approvals);
      if (chosen.length > 0) await consumeApprovals(token, chosen, data.approvalDigest);
    }
    const result = await rpc<string>("kasa_pin_checkout_reserve", {
      p_token: token, p_operation: operation,
      p_digest: createHash("sha256").update(JSON.stringify(body)).digest("hex"),
      p_before: snapshot, p_data: data,
    });
    if (result === "denied") throw new SaleDenied("Brak dostępu do rezerwacji.");
    if (result !== "ok") throw new SaleConflict("Koszyk się zmienił albo sklep ma oczekującą płatność. Sprawdź stan płatności.");
    const out = checkoutResult(await checkoutRead(token, operation));
    if (loyaltyCardNumber && out.checkout) out.checkout.binding = cardpayBinding(String(operation), loyaltyCardNumber);
    return out;
  }

  const entry = await checkoutRead(token, operation);
  if (!entry || entry.storeId !== process.env.KASA_BANK_STORE_ID)
    throw new SaleDenied("Zlecenie jest niedostępne dla tej sesji.");
  if (entry.status !== "pending") return checkoutResult(entry);
  const command = action === "checkout-charge" ? "charge" : action === "checkout-cancel" ? "cancel" : "status";
  let credentials = {};
  if (command === "charge") {
    const snapshot = await read(token);
    if (entry.storeId !== snapshot.work.store || entry.operation !== operation)
      throw new SaleDenied("Brak dostępu do płatności.");
    // Only the employee who reserved the receipt may initiate the debit.
    if (!(await rpc<boolean>("kasa_pin_checkout_actor", {p_token: token, p_operation: operation})))
      throw new SaleDenied("Tylko kasjer tej sprzedaży może zlecić płatność.");
    const {method, cardNumber, barcode, code, pin} = body;
    if (method === "cardpay") {
      valid(typeof body.loyaltyCardNumber === "string" && /^\d{1,40}$/.test(body.loyaltyCardNumber) &&
        typeof body.binding === "string" && body.binding === cardpayBinding(operation, body.loyaltyCardNumber),
        "Nieprawidłowe powiązanie CardPay. Wróć do wyboru klienta.");
      credentials = { method, loyaltyCardNumber: body.loyaltyCardNumber };
    } else {
      valid((method === "card" && ((typeof cardNumber === "string" && /^\d{16}$/.test(cardNumber))
        || (typeof barcode === "string" && /^\d{13}$/.test(barcode)))) ||
        (method === "code" && typeof code === "string" && /^\d{6}$/.test(code)), "Podaj prawidłową kartę lub kod banku.");
      valid(typeof pin === "string" && (method === "code" || entry.amount >= 5000 ? /^\d{4}$/.test(pin) : /^\d{0,4}$/.test(pin)), "Podaj PIN klienta z banku.");
      credentials = method === "code" ? { method, code, pin } : { method, cardNumber, barcode, pin };
    }
  }
  const { url, key } = kasaBankEndpoint("checkout");
  let outcome: Checkout["status"];
  try {
    const response = await fetch(url, {
      method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", "x-bank-key": key, "idempotency-key": entry.operation },
      body: JSON.stringify({ ...credentials, command, storeId: entry.storeId, amount: entry.amount, channel: "pos", receiptId: entry.operation }),
    });
    if (!response.ok) return checkoutResult(entry);
    const result = await response.json();
    if (result.ok !== true || result.amount !== entry.amount ||
        (result.status !== "paid" && result.status !== "declined" && result.status !== "cancelled"))
      return checkoutResult(entry);
    outcome = result.status;
  } catch {
    return checkoutResult(entry);
  }

  try {
    const saved = await rpc<Checkout | null>("kasa_pin_checkout_finish", {
      p_token: token, p_operation: operation, p_outcome: outcome,
    });
    return checkoutResult(saved ?? entry);
  } catch (error) {
    if (!(error instanceof KasaStorageError)) throw error;
    return checkoutResult(entry);
  }
}


export async function cardpayReceiptInfo(token: string, receiptId: unknown) {
  valid(id(receiptId), "Brak identyfikatora paragonu.");
  const snapshot = await read(token, null, receiptId);
  valid(snapshot.receipt, "Paragon jest niedostępny.");
  const receipt = receiptFromRow(snapshot.receipt);
  if (receipt.payment !== "card") return { cardpay: false };
  const info = await bankCardpayInfo(receipt.id);
  if (!info?.cardpay) return { cardpay: false };
  return {
    cardpay: true,
    paid: Number(info.amount ?? 0),
    refunded: Number(info.refunded ?? 0),
    remaining: Math.max(0, receipt.total - receipt.refundedTotal),
  };
}

export async function cardpayRefund(token: string, command: Record<string, unknown>) {
  const operation = command.operation;
  valid(operationId(operation), "Brak identyfikatora operacji.");
  const receiptId = command.receiptId;
  valid(id(receiptId), "Nieprawidłowe powiązanie.");
  const digest = createHash("sha256").update(JSON.stringify(command)).digest("hex");
  const previous = await rpc<Saved | null>("kasa_pin_sale_result", { p_token: token, p_operation: operation, p_digest: digest });
  if (previous) return projectResult(previous);
  const snapshot = await read(token, null, receiptId);
  valid(snapshot.receipt, "Paragon jest niedostępny.");
  const receipt = receiptFromRow(snapshot.receipt);
  valid(receipt.payment === "card", "Zwrot CardPay dotyczy tylko paragonu opłaconego CardPay.");
  const info = await bankCardpayInfo(receipt.id);
  valid(info?.cardpay === true, "Ten paragon nie został opłacony potwierdzonym CardPay.");
  const data = makeRefund(snapshot, { ...command, method: "cardpay" }, String(operation), new Date());
  const amount = Number((data.refund as DbRow).amount);
  valid(cents(amount) && amount > 0, "Nieprawidłowa kwota zwrotu.");
  const paid = await bankCardpayRefund(String(operation), receipt.id, amount);
  if (!paid) throw new Error("Bank nie potwierdził zwrotu CardPay. Paragon nie został zmieniony.");
  return projectResult(await rpc<Saved>("kasa_pin_sale_commit", {
    p_token: token, p_operation: operation, p_digest: digest, p_before: snapshot, p_data: data,
    p_customer: null, p_receipt: receiptId,
  }));
}
