import "server-only";
import {createHash} from "node:crypto";
import type {Backend} from "./backend";
import type {Staff} from "./types";
import {rpc,validIdentifier} from "./kasa-pin-server";
import {workFromSnapshot, type WorkSnapshot} from "./kasa-work-server";
import {addOvertimeGrantFor,loadOvertimeGrants,removeOvertimeGrantFor,respondOvertimeGrantFor,OVERTIME_GRANTS_KEY} from "./work-actions";
import {PayConflict,PayDenied} from "./kasa-pay-server";

type Snapshot={work:WorkSnapshot; staff: Pick<Staff,"id"|"name"|"role">[]};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function overtime(token:string,input:Record<string,unknown>){
 const action=input.action;
 if(!["list","grant","respond","remove"].includes(String(action)))throw Error("Nieznane polecenie.");
 const operation=input.operation;
 const digest=createHash("sha256").update("overtime:"+JSON.stringify(input)).digest("hex");
 if(action!=="list"){
   if(typeof operation!=="string"||!uuid.test(operation))throw Error("Brak identyfikatora operacji.");
   const result=await rpc<{status:string}|null>("kasa_pin_sale_result",{p_token:token,p_operation:operation,p_digest:digest});
   if(result?.status==="ok")return {ok:true};
   if(result)throw new PayConflict("Identyfikator operacji został już użyty.");
 }
 const snapshot=await rpc<Snapshot|null>("kasa_pin_overtime_read",{p_token:token});
 if(!snapshot?.work)throw new PayDenied("Brak dostępu do nadgodzin.");
 const {work}=snapshot;
 const actor={id:work.staff,name:work.name,role:work.role};
 const base=workFromSnapshot(token,work).repository;
 const repository = {
   ...base,
   listStaff:async (store:string)=>store===work.store?snapshot.staff:[],
   saveSetting:async(store:string,key:string,value:unknown)=>{
     if(store!==work.store||key!==OVERTIME_GRANTS_KEY)throw new PayDenied("Brak uprawnień do zapisu.");
     const result=await rpc("kasa_pin_overtime_save",{p_token:token,p_operation:operation,p_digest:digest,p_before:snapshot,p_grants:value});
     if(result==="conflict")throw new PayConflict("Pula nadgodzin się zmieniła. Ponów operację.");
     if(result!=="ok")throw new PayDenied("Operacja niedozwolona.");
   },
 } as Backend;
 const canManage=actor.role==="owner"||(actor.role==="manager"&&(await workFromSnapshot(token,work).status()).maySell);
 if(action==="list"){
   const grants=await loadOvertimeGrants(repository,work.store);
   return {grants:canManage?grants:grants.filter(grant=>grant.staffId===actor.id),
     staff:canManage?snapshot.staff:[],canManage};
 }
 if(action==="grant"){
   if(!canManage)throw new PayDenied("Brak uprawnień do przydziału.");
   if(!validIdentifier(input.staffId)||typeof input.hours!=="number"||!Number.isFinite(input.hours)||input.hours<0.25||input.hours>12||
      typeof input.day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(input.day))throw Error("Sprawdź datę i liczbę godzin.");
   const date=new Date(input.day+"T12:00:00Z");
   if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==input.day)throw Error("Nieprawidłowa data.");
   await addOvertimeGrantFor(actor,repository,work.store,{staffId:input.staffId,hours:input.hours,day:input.day});
 }else if(action==="respond"){
   if(!validIdentifier(input.grant)||typeof input.accept!=="boolean")throw Error("Wybierz decyzję.");
   await respondOvertimeGrantFor(actor,repository,work.store,input.grant,input.accept);
 }else if(action==="remove"){
   if(!canManage)throw new PayDenied("Brak uprawnień do cofnięcia.");
   if(!validIdentifier(input.grant))throw Error("Wybierz zlecenie.");
   await removeOvertimeGrantFor(actor,repository,work.store,input.grant);
 }
 return {ok:true};
}
