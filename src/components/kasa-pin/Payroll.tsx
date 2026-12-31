"use client";
import {useState} from "react";
import {Alert,Btn,Field,Input} from "@/components/ui";
import {fmtPln} from "@/lib/money";
import {PAY_PERIOD_LABEL, type PayPeriodKind, type PeriodPayBreakdown} from "@/lib/work";
import {pinRequest} from "./request";

type Summary={
  role:string;
  reports:{id:string;closedAt:string;status?:string}[];
  rows:(PeriodPayBreakdown&{id:string;name:string;rate:number})[];
};
const STATUS:Record<string,string>={draft:"Szkic",submitted:"Oddany",approved:"Zatwierdzony",rejected:"Odrzucony"};
export default function Payroll(){
  const [period,setPeriod]=useState<PayPeriodKind>("currentMonth");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [note,setNote]=useState("");
  const [data,setData]=useState<Summary>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function refresh(){setData(await pinRequest<Summary>("pay",{action:"summary",period,from,to}));}
  async function run(fn:()=>Promise<void>){
    setBusy(true);setError("");
    try{await fn();}catch(e){setError(e instanceof Error?e.message:"Nie udało się wykonać operacji.");}
    finally{setBusy(false);}
  }
  return <details className="space-y-3 rounded-xl border p-4">
    <summary className="cursor-pointer font-bold">Raporty i podsumowanie płac</summary>
    <Field label="Okres"><select value={period} onChange={e=>setPeriod(e.target.value as PayPeriodKind)}>
      {Object.entries(PAY_PERIOD_LABEL).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></Field>
    {period==="range"&&<div className="grid grid-cols-2 gap-2">
      <Field label="Od"><Input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></Field>
      <Field label="Do"><Input type="date" value={to} onChange={e=>setTo(e.target.value)}/></Field>
    </div>}
    <Btn disabled={busy} onClick={()=>void run(refresh)}>Pokaż podsumowanie</Btn>
    {error&&<Alert tone="error">{error}</Alert>}
    {data&&<>
      <ul className="divide-y">{data.rows.map(row=><li className="py-2" key={row.id}>
        {row.name} · {row.regularHours} h + {row.overtimeHours} h nadgodzin · {fmtPln(row.rate)}/h · <b>{fmtPln(row.total)}</b>
      </li>)}</ul>
      <Field label="Notatka lub powód odrzucenia"><Input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></Field>
      {data.reports.map(report=><div key={report.id} className="flex flex-wrap items-center gap-2 border-t py-2">
        <span>{new Date(report.closedAt).toLocaleString("pl-PL")} · {STATUS[report.status??""]??"—"}</span>
        {(report.status==="draft"||report.status==="rejected")&&<Btn size="sm" disabled={busy} onClick={()=>void run(async()=>{
          await pinRequest("pay",{action:"submit",shift:report.id,note});await refresh();
        })}>Oddaj raport</Btn>}
        {data.role==="owner"&&report.status==="submitted"&&(["approve","reject"] as const).map(action=><Btn key={action} size="sm"
          disabled={busy} onClick={()=>void run(async()=>{await pinRequest("pay",{action,shift:report.id,note});await refresh();})}>
          {action==="approve"?"Zatwierdź raport":"Odrzuć raport"}
        </Btn>)}
      </div>)}
    </>}
  </details>;
}
