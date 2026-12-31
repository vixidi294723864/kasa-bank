import "server-only";
import {createHash} from "node:crypto";
import type {Backend} from "./backend";
import type {Shift,Staff} from "./types";
import {canViewPayRow} from "./permissions";
import {calcPeriodPay,normalizeWorkSettings,PAY_PERIOD_LABEL,payPeriodBounds,roleRateFor,type PayPeriodKind} from "./work";
import {reviewReportFor,submitReportFor} from "./work-actions";
import {shiftFromRow} from "./supabase-backend";
import {rpc,validIdentifier} from "./kasa-pin-server";
import {workFromSnapshot,type WorkSnapshot} from "./kasa-work-server";

export class PayDenied extends Error {}
export class PayConflict extends Error {}
export type PaySnapshot={work:WorkSnapshot;shifts:Record<string,unknown>[];staff:Pick<Staff,"id"|"role"|"name">[];bonuses:Record<string,number>;entries:{id:string;staff_id:string;name:string;amount:number;kind:string}[]|null};
export async function readyToReply(token:string){
  const snapshot=await rpc<PaySnapshot|null>("kasa_pin_reports",{p_token:token});
  if(!snapshot?.work || (snapshot.work.role==="manager"&&!(await workFromSnapshot(token,snapshot.work).status()).maySell)){
    throw new PayDenied("Brak uprawnień lub menedżer nie pracuje na zmianie.");
  }
  return snapshot;
}

function reportRevision(report: NonNullable<Shift["report"]>) {
  return createHash("sha256").update(JSON.stringify(report)).digest("hex");
}

function reportHours(value: unknown, report: NonNullable<Shift["report"]>) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Nieprawidłowe korekty godzin.");
  const changes = Object.entries(value);
  if (changes.length > report.staff.length || changes.some(([id, hours])=>
    !report.staff.some(row=>row.staffId===id) || typeof hours!=="number" || !Number.isFinite(hours) || hours<0 || hours>48))
    throw Error("Wpisz od 0 do 48 godzin w pozycji istniejącego pracownika.");
  return Object.fromEntries(changes);
}

export function payroll(s:PaySnapshot,input:{period?:string;from?:string;to?:string}){
  const period=input.period??"currentMonth";
  if(!Object.hasOwn(PAY_PERIOD_LABEL,period))throw Error("Nieprawidłowy okres.");
  const bounds=payPeriodBounds(period as PayPeriodKind,new Date(),{from:input.from,to:input.to});
  if(!Number.isFinite(Date.parse(bounds.fromIso))||!Number.isFinite(Date.parse(bounds.toIso)))throw Error("Nieprawidłowe daty.");
  const settings=normalizeWorkSettings(s.work.settings);
  const shifts=s.shifts.map(shiftFromRow);
  const actor={id:s.work.staff,role:s.work.role};
  return {
    role:actor.role,
    ...(actor.role==="owner"?{
      payRevision:payRevision(s),roleRates:settings.roleRates,entries:s.entries??[],
    }:{}),
    rows:s.staff.filter(person=>canViewPayRow(actor,person)).map(person=>{
      const rate=roleRateFor(settings,person.role);
      return {id:person.id,name:person.name,rate,...calcPeriodPay({
        ...bounds,staffId:person.id,hourlyRate:rate,overtimeMultiplierPercent:settings.overtimeMultiplierPercent,
        bonusesNet:s.bonuses[person.id]??0,shifts,
      })};
    }),
    reports:shifts.slice(0,60).map(shift=>({
      id:shift.id,closedAt:shift.closedAt,status:shift.report?.status,
      revision:shift.report?reportRevision(shift.report):undefined,
      hours:shift.report?.status==="draft"||shift.report?.status==="rejected"?shift.report.staff.map(row=>({
        id:row.staffId,name:row.staffName,regular:row.regularHours??row.hours,overtime:row.overtimeHours??0,
      })):undefined,
    })),
  };
}

export async function reportOperation(token:string,s:PaySnapshot,input:{action:string;shift?:string;note?:string;revision?:unknown;regular?:unknown;overtime?:unknown}){
  if(!validIdentifier(input.shift))throw Error("Wybierz raport.");
  const before=s.shifts.map(shiftFromRow).find(shift=>shift.id===input.shift);
  if(!before?.report)throw new PayDenied("Brak dostępu do raportu.");
  if ((input.revision!==undefined || input.regular!==undefined || input.overtime!==undefined)
    && input.revision!==reportRevision(before.report)) throw new PayConflict("Raport się zmienił. Odśwież dane przed wprowadzeniem korekty.");
  const actor={id:s.work.staff,name:s.work.name,role:s.work.role};
  const repo={saveShift:async(next:Shift)=>{
    const result=await rpc("kasa_pin_report_save",{p_token:token,p_id:next.id,p_before:before.report,p_work:s.work,p_report:next.report});
    if(result==="conflict")throw new PayConflict("Raport się zmienił. Odśwież dane.");
    if(result!=="ok")throw new PayDenied("Brak dostępu do zapisu raportu.");
  }} as Pick<Backend,"saveShift"> as Backend;
  const note=typeof input.note==="string"?input.note.slice(0,1000):"";
  if(input.action==="submit")await submitReportFor(actor,repo,before,{
    note,regular:reportHours(input.regular,before.report),overtime:reportHours(input.overtime,before.report),
  });
  else if(input.action==="approve"||input.action==="reject")
    await reviewReportFor(actor,repo,before,input.action==="approve"?"approved":"rejected",note);
}


function payRevision(snapshot: PaySnapshot) {
  return createHash("sha256").update(JSON.stringify(snapshot.work.settings)).digest("hex");
}

export async function editPay(token:string,snapshot:PaySnapshot,body:Record<string,unknown>) {
  if(snapshot.work.role!=="owner")throw new PayDenied("Tylko właściciel może zmieniać stawki i korekty płac.");
  const action=body.action;
  let id:string|null=null;
  let target:string|null=null;
  let name:string|null=null;
  let amount:number|null=null;
  let kind:string|null=null;
  let settings=null;
  if(action==="rates"){
    if(body.revision!==payRevision(snapshot))throw new PayConflict("Stawki lub ustawienia pracy się zmieniły. Odśwież dane.");
    const {seller,manager}=body;
    if(typeof seller!=="number"||typeof manager!=="number"||
      [seller,manager].some(value=>!Number.isSafeInteger(value)||value<0||value>100_000_000))
      throw Error("Podaj poprawne stawki w groszach.");
    const current=normalizeWorkSettings(snapshot.work.settings);
    settings={...current,roleRates:{...current.roleRates,seller,manager}};
  }else if(action==="add-adjustment"){
    if(typeof body.operation!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(body.operation))
      throw Error("Brak identyfikatora korekty.");
    id="bon_"+body.operation;
    if(!validIdentifier(body.staff)||!snapshot.staff.some(person=>person.id===body.staff))throw Error("Wybierz pracownika.");
    target=body.staff;
    name=typeof body.name==="string"?body.name.trim():null;
    const value=body.amount;
    if(!name||name.length<2||name.length>80||typeof value!=="number"||!Number.isSafeInteger(value)||value<=0||value>100_000_000)
      throw Error("Podaj nazwę i dodatnią kwotę korekty.");
    amount=value;
    if(body.kind!=="bonus"&&body.kind!=="allowance"&&body.kind!=="penalty")throw Error("Wybierz rodzaj korekty.");
    kind=body.kind;
  }else{
    if(!validIdentifier(body.id))throw Error("Wybierz korektę.");
    id=body.id;
  }
  const edit=action==="rates"?"rates":action==="add-adjustment"?"add":"remove";
  const result=await rpc("kasa_pin_pay_edit",{p_token:token,p_action:edit,p_work:snapshot.work,p_id:id,
    p_target:target,p_name:name,p_amount:amount,p_kind:kind,p_settings:settings});
  if(result==="conflict")throw new PayConflict("Dane płacowe się zmieniły. Odśwież podsumowanie.");
  if(result!=="ok")throw new PayDenied("Brak dostępu do zmiany płac.");
}
