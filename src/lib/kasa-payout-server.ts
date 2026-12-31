import "server-only";
import { createHash } from "node:crypto";
import { kasaBankEndpoint } from "./kasa-bank-server";
import { PayConflict, PayDenied, type PaySnapshot } from "./kasa-pay-server";
import { rpc } from "./kasa-pin-server";
import { shiftFromRow } from "./supabase-backend";
import { calcPeriodPay, normalizeWorkSettings, payPeriodBounds, PAY_PERIOD_LABEL, roleRateFor, type PayPeriodKind } from "./work";
import { workFromSnapshot } from "./kasa-work-server";

type Item = {staffId:string;name:string;amount:number};
type Result = {id:string;orderId:string;items:{staffId:string;amount:number;status:"paid"|"no_account"|"error"}[]};
type Batch = {id:string;storeId:string;period:string;items:Item[];result:Result|null};
type Claim = [staffId:string,source:string];
type Facts = {
  snapshot:PaySnapshot;
  cutoff:string;
  claims:Claim[];
  adjustments:{id:string;staff_id:string;amount:number;kind:string}[];
};

function preview(facts:Facts,body:Record<string,unknown>) {
  const period=body.period;
  if(typeof period!=="string"||!Object.hasOwn(PAY_PERIOD_LABEL,period))throw Error("Wybierz okres wypłaty.");
  const from=typeof body.from==="string"?body.from:undefined;
  const to=typeof body.to==="string"?body.to:undefined;
  if(period==="range"&&(!from||!to||!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)))
    throw Error("Podaj daty okresu wypłaty.");
  const bounds=payPeriodBounds(period as PayPeriodKind,new Date(),{from,to});
  const first=Math.max(Date.parse(facts.cutoff),Date.parse(bounds.fromIso));
  const last=Date.parse(bounds.toIso);
  const shifts=facts.snapshot.shifts.map(shiftFromRow).filter(shift=>{
    const time=Date.parse(shift.closedAt??"");
    return (shift.report?.status==="submitted"||shift.report?.status==="approved") && time>=first && time<last;
  });
  const used=new Set(facts.claims.map(claim=>JSON.stringify(claim)));
  const unclaimed=(staffId:string,source:string)=>!used.has(JSON.stringify([staffId,source]));
  const settings=normalizeWorkSettings(facts.snapshot.work.settings);
  const items:Item[]=[];
  const claims:Claim[]=[];
  for(const person of facts.snapshot.staff){
    if(person.role!=="seller"&&person.role!=="manager")continue;
    const reports=shifts.filter(shift=>unclaimed(person.id,"shift:"+shift.id)&&shift.report?.staff.some(row=>row.staffId===person.id));
    const adjustments=facts.adjustments.filter(row=>row.staff_id===person.id&&unclaimed(person.id,"adjustment:"+row.id));
    const bonusesNet=adjustments.reduce((sum,row)=>sum+(row.kind==="penalty"?-row.amount:row.amount),0);
    const amount=calcPeriodPay({...bounds,shifts:reports,staffId:person.id,hourlyRate:roleRateFor(settings,person.role),
      overtimeMultiplierPercent:settings.overtimeMultiplierPercent,bonusesNet}).total;
    if(amount<=0)continue;
    if(!Number.isSafeInteger(amount)||amount>100_000_000)throw Error("Kwota poza zakresem wypłat.");
    items.push({staffId:person.id,name:person.name.slice(0,80),amount});
    claims.push(...reports.map((shift):Claim=>[person.id,"shift:"+shift.id]),
      ...adjustments.map((row):Claim=>[person.id,"adjustment:"+row.id]));
  }
  if(items.length>100)throw Error("Paczka przekracza 100 pracowników.");
  // The labels are for the ledger. The source keys prevent duplicate settlement across overlapping periods.
  const label=PAY_PERIOD_LABEL[period as PayPeriodKind]+" · "+bounds.fromIso.slice(0,10)+" / "+bounds.toIso.slice(0,10);
  const revision=createHash("sha256").update(JSON.stringify([label,items,claims])).digest("hex");
  return {label,items,claims,revision};
}

const readBatch=(token:string,id:string|null)=>rpc<Batch|null>("kasa_pin_payout_read",{p_token:token,p_id:id});
function publicBatch(batch:Batch|null) {
  if (!batch) return null;
  const {id,period,items,result}=batch;
  return {id,period,items,result};
}

function verified(result:Result,batch:Batch) {
  if(result.id!==batch.id||typeof result.orderId!=="string"||!result.orderId||
      !Array.isArray(result.items)||result.items.length!==batch.items.length)return false;
  return result.items.every((item,index)=>item&&item.staffId===batch.items[index].staffId&&
    item.amount===batch.items[index].amount&&["paid","no_account","error"].includes(item.status));
}

export async function payout(token:string,snapshot:PaySnapshot,body:Record<string,unknown>) {
  if(snapshot.work.store!==process.env.KASA_BANK_STORE_ID)throw new PayDenied("Sklep nie jest połączony z bankiem.");
  if(body.action==="payout-open")return {batch:publicBatch(await readBatch(token,null))};
  if(body.action==="payout-quote"||body.action==="payout-reserve"){
    const facts=await rpc<Facts|null>("kasa_pin_payout_sources",{p_token:token});
    if(!facts)throw new PayDenied("Wypłaty oczekują na uzgodnienie wcześniejszych rozliczeń.");
    if(facts.snapshot.work.role==="manager"&&!(await workFromSnapshot(token,facts.snapshot.work).status()).maySell)
      throw new PayDenied("Menedżer musi pracować na zmianie.");
    const quote=preview(facts,body);
    if(body.action==="payout-quote")return {label:quote.label,items:quote.items,revision:quote.revision};
    kasaBankEndpoint("payout-batch");
    if(!quote.items.length)throw Error("Brak nierozliczonych kwot.");
    if(body.revision!==quote.revision)throw new PayConflict("Kwoty wypłat się zmieniły. Sprawdź podsumowanie ponownie.");
    const id=crypto.randomUUID();
    const result=await rpc("kasa_pin_payout_reserve",{p_token:token,p_id:id,p_before:facts,p_period:quote.label,
      p_items:quote.items,p_claims:quote.claims});
    if(result==="denied")throw new PayDenied("Brak uprawnień do rezerwacji wypłat.");
    if(result!=="ok")throw new PayConflict("Stan płac się zmienił lub sklep ma oczekującą paczkę.");
    return {batch:publicBatch(await readBatch(token,id))};
  }

  if(typeof body.id!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.id))
    throw Error("Nieprawidłowy identyfikator paczki.");
  const batch=await readBatch(token,body.id);
  if(!batch||batch.storeId!==snapshot.work.store)throw new PayDenied("Paczka jest niedostępna dla tej sesji.");
  if(batch.result)return {batch:publicBatch(batch)};
  const {url,key}=kasaBankEndpoint("payout-batch");
  try{
    const response=await fetch(url,{method:"POST",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000),
      headers:{"Content-Type":"application/json","x-bank-key":key,"idempotency-key":batch.id},
      body:JSON.stringify({storeId:batch.storeId,period:batch.period,items:batch.items})});
    if(!response.ok)return {batch:publicBatch(batch)};
    const bank=await response.json();
    if(bank?.ok!==true||!verified(bank,batch))return {batch:publicBatch(batch)};
    const result={id:bank.id,orderId:bank.orderId,items:bank.items.map(({staffId,amount,status}:Result["items"][number])=>({staffId,amount,status}))};
    const finished=await rpc<Batch|null>("kasa_pin_payout_finish",{p_token:token,p_id:batch.id,p_result:result});
    return {batch:publicBatch(finished??batch)};
  }catch(error){
    if(error instanceof PayDenied)throw error;
    return {batch:publicBatch(batch)};
  }
}
