import "server-only";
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
type PaySnapshot={work:WorkSnapshot;shifts:Record<string,unknown>[];staff:Pick<Staff,"id"|"role"|"name">[];bonuses:Record<string,number>};
export async function readyToReply(token:string){
  const snapshot=await rpc<PaySnapshot|null>("kasa_pin_reports",{p_token:token});
  if(!snapshot?.work || (snapshot.work.role==="manager"&&!(await workFromSnapshot(token,snapshot.work).status()).maySell)){
    throw new PayDenied("Brak uprawnień lub menedżer nie pracuje na zmianie.");
  }
  return snapshot;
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
    rows:s.staff.filter(person=>canViewPayRow(actor,person)).map(person=>{
      const rate=roleRateFor(settings,person.role);
      return {id:person.id,name:person.name,rate,...calcPeriodPay({
        ...bounds,staffId:person.id,hourlyRate:rate,overtimeMultiplierPercent:settings.overtimeMultiplierPercent,
        bonusesNet:s.bonuses[person.id]??0,shifts,
      })};
    }),
    reports:shifts.slice(0,60).map(shift=>({id:shift.id,closedAt:shift.closedAt,status:shift.report?.status})),
  };
}

export async function reportOperation(token:string,s:PaySnapshot,input:{action:string;shift?:string;note?:string}){
  if(!validIdentifier(input.shift))throw Error("Wybierz raport.");
  const before=s.shifts.map(shiftFromRow).find(shift=>shift.id===input.shift);
  if(!before?.report)throw new PayDenied("Brak dostępu do raportu.");
  const actor={id:s.work.staff,name:s.work.name,role:s.work.role};
  const repo={saveShift:async(next:Shift)=>{
    const result=await rpc("kasa_pin_report_save",{p_token:token,p_id:next.id,p_before:before.report,p_work:s.work,p_report:next.report});
    if(result==="conflict")throw new PayConflict("Raport się zmienił. Odśwież dane.");
    if(result!=="ok")throw new PayDenied("Brak dostępu do zapisu raportu.");
  }} as Pick<Backend,"saveShift"> as Backend;
  const note=typeof input.note==="string"?input.note.slice(0,1000):"";
  if(input.action==="submit")await submitReportFor(actor,repo,before,{note});
  else if(input.action==="approve"||input.action==="reject")
    await reviewReportFor(actor,repo,before,input.action==="approve"?"approved":"rejected",note);
}
