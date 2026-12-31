"use client";
import {useRef,useState} from "react";
import {Alert,Btn,Field,Input} from "@/components/ui";
import {OVERTIME_STATUS_LABEL} from "@/lib/work";
import type {OvertimeGrant} from "@/lib/types";
import {pinRequest} from "./request";

type Overview={grants:OvertimeGrant[];staff:{id:string;name:string}[];canManage:boolean};
type Command={action:string;operation:string;[key:string]:unknown};
export default function Overtime(){
 const [state,setState]=useState<Overview>();
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [retry,setRetry]=useState(false);
 const pending=useRef<Command|null>(null);
 async function load(){setState(await pinRequest<Overview>("overtime",{action:"list"}));}
 async function run(input?:Record<string,unknown>){
   setBusy(true);setError("");
   try{
     if(input&&!pending.current)pending.current={...input,action:String(input.action),operation:crypto.randomUUID()};
     if(pending.current){
       await pinRequest("overtime",pending.current);
       pending.current=null;setRetry(false);
     }
     await load();
   }catch(e){
     if(e instanceof Error&&"status" in e&&[400,403].includes(Number(e.status)))pending.current=null;
     setError(e instanceof Error?e.message:"Operacja nie powiodła się.");
     setRetry(!!pending.current);
   }finally{setBusy(false);}
 }
 return <details className="space-y-3 rounded-xl border p-4">
   <summary className="cursor-pointer font-bold">Nadgodziny</summary>
   {error&&<Alert tone="error">{error}</Alert>}
   <Btn disabled={busy} variant="secondary" onClick={()=>void run()}>{retry?"Ponów operację":"Wczytaj nadgodziny"}</Btn>
   {state?.canManage&&<form className="grid gap-2" onSubmit={e=>{
     e.preventDefault();const data=new FormData(e.currentTarget);
     void run({action:"grant",staffId:data.get("staff"),day:data.get("day"),hours:Number(data.get("hours"))});
   }}>
     <Field label="Pracownik"><select name="staff" required>{state.staff.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
     <Field label="Dzień"><Input type="date" name="day" required /></Field>
     <Field label="Godziny"><Input type="number" name="hours" min={0.25} max={12} step={0.25} required /></Field>
     <Btn disabled={busy||retry}>Zleć nadgodziny</Btn>
   </form>}
   {state?.grants.map(g=><div key={g.id} className="flex flex-wrap items-center gap-2 border-t py-2">
     <span>{g.day} · {g.minutes/60} h · {OVERTIME_STATUS_LABEL[g.status??"accepted"]}</span>
     {state.canManage?<Btn size="sm" disabled={busy||retry} onClick={()=>void run({action:"remove",grant:g.id})}>Cofnij</Btn>:
       g.status==="pending"&&<>
         <Btn size="sm" disabled={busy||retry} onClick={()=>void run({action:"respond",grant:g.id,accept:true})}>Zaakceptuj</Btn>
         <Btn size="sm" disabled={busy||retry} onClick={()=>void run({action:"respond",grant:g.id,accept:false})}>Odrzuć</Btn>
       </>}
   </div>)}
 </details>;
}
