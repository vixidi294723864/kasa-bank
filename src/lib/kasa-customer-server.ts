import "server-only";
import { createHash } from "node:crypto";
import { rpc, validIdentifier } from "./kasa-pin-server";
import { customerFromRow } from "./supabase-backend";
import { workFromSnapshot, type WorkSnapshot } from "./kasa-work-server";
import { SaleConflict, SaleDenied } from "./kasa-sale-server";

const revision=(row:Record<string,unknown>)=>createHash("sha256").update(JSON.stringify(row)).digest("hex");

export async function manageLoyalty(token:string,body:Record<string,unknown>){
  const work=await rpc<WorkSnapshot|null>("kasa_pin_work_read",{p_token:token});
  if(!work||(work.role!=="owner"&&work.role!=="manager")||
    (work.role==="manager"&&!(await workFromSnapshot(token,work).status()).maySell))
    throw new SaleDenied("Brak dostępu do klientów sklepu.");
  const rows=await rpc<Record<string,unknown>[]|null>("kasa_pin_customers",{p_token:token});
  if(!rows)throw new SaleDenied("Brak dostępu do klientów sklepu.");
  if(body.action==="customers-list")return {customers:rows.map(row=>({...customerFromRow(row),revision:revision(row)}))};
  if(work.role!=="owner")throw new SaleDenied("Tylko właściciel może edytować klientów.");
  if(!validIdentifier(body.id))throw Error("Nieprawidłowy identyfikator klienta.");
  const existing=rows.find(row=>row.id===body.id);
  const expected=existing?revision(existing):null;
  if(body.revision!==expected)throw new SaleConflict("Dane klienta się zmieniły. Odśwież listę.");
  let data=null;
  if(body.action==="customers-save"){
    const first=typeof body.firstName==="string"?body.firstName.trim():"";
    const last=typeof body.lastName==="string"?body.lastName.trim():"";
    const {number,points}=body;
    if(first.length<2||last.length<2||first.length>100||last.length>100||
      typeof number!=="string"||!/^\d{4,40}$/.test(number)||
      typeof points!=="number"||!Number.isFinite(points)||points<0||points>9_999_999_999.99)
      throw Error("Podaj imię, nazwisko, numer karty i nieujemne saldo.");
    data={first_name:first,last_name:last,number,points};
  }else if(!existing){
    throw new SaleDenied("Klient jest niedostępny w tym sklepie.");
  }
  const saved=await rpc("kasa_pin_customer_write",{p_token:token,p_id:body.id,p_before:existing??null,p_data:data});
  if(saved==="conflict")throw new SaleConflict("Numer jest już zajęty, dane się zmieniły lub sklep oczekuje na płatność.");
  if(saved!=="ok")throw new SaleDenied("Brak uprawnień do zmiany klienta.");
  const next=await rpc<Record<string,unknown>[]|null>("kasa_pin_customers",{p_token:token});
  const row=next?.find(customer=>customer.id===body.id);
  return {revision:row?revision(row):null};
}
