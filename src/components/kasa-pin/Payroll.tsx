"use client";
import {useRef,useState} from "react";
import {Alert,Btn,Field,Input} from "@/components/ui";
import {fmtPln,fmtPlnPlain,parsePln} from "@/lib/money";
import {PAY_PERIOD_LABEL, type PayPeriodKind, type PeriodPayBreakdown} from "@/lib/work";
import {pinRequest} from "./request";

type ReportHours={id:string;name:string;regular:number;overtime:number};
type Summary={
  role:string;
  payRevision?:string;
  roleRates?:{seller:number;manager:number};
  entries?:{id:string;staff_id:string;name:string;amount:number;kind:string}[];
  reports:{id:string;closedAt:string;status?:string;revision?:string;hours?:ReportHours[]}[];
  rows:(PeriodPayBreakdown&{id:string;name:string;rate:number})[];
};
type PayoutItem={staffId:string;name:string;amount:number};
type PayoutQuote={label:string;items:PayoutItem[];revision:string};
type PayoutBatch={
  id:string;period:string;items:PayoutItem[];
  result:{orderId:string;items:{staffId:string;amount:number;status:string}[]}|null;
};
const STATUS:Record<string,string>={draft:"Szkic",submitted:"Oddany",approved:"Zatwierdzony",rejected:"Odrzucony"};
export default function Payroll(){
  const [period,setPeriod]=useState<PayPeriodKind>("currentMonth");
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [note,setNote]=useState("");
  const [data,setData]=useState<Summary>();
  const [adjustments,setAdjustments]=useState<Record<string,ReportHours[]>>({});
  const [rates,setRates]=useState({seller:"",manager:""});
  const [entry,setEntry]=useState({staff:"",name:"",amount:"",kind:"bonus"});
  const entryAttempt=useRef<{payload:string;operation:string}|null>(null);
  const [payoutQuote,setPayoutQuote]=useState<PayoutQuote|null>(null);
  const [batch,setBatch]=useState<PayoutBatch|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function refresh(){
    const next=await pinRequest<Summary>("pay",{action:"summary",period,from,to});
    setData(next);
    if(next.roleRates)setRates({seller:fmtPlnPlain(next.roleRates.seller),manager:fmtPlnPlain(next.roleRates.manager)});
    setAdjustments({});
    setPayoutQuote(null);
  }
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
      <details className="space-y-2">
        <summary className="cursor-pointer font-semibold">Wypłaty BankSawrk</summary>
        <Btn disabled={busy} onClick={()=>void run(async()=>{
          const current=await pinRequest<{batch:PayoutBatch|null}>("pay",{action:"payout-open"});
          setBatch(current.batch);
          setPayoutQuote(null);
          if(!current.batch)setPayoutQuote(await pinRequest<PayoutQuote>("pay",{action:"payout-quote",period,from,to}));
        })}>Sprawdź oczekującą paczkę i oblicz wypłaty</Btn>
        {payoutQuote&&<div>
          <p>{payoutQuote.label}</p>
          {!payoutQuote.items.length&&<p>Brak nierozliczonych kwot.</p>}
          {payoutQuote.items.map(row=><p key={row.staffId}>{row.name} · {fmtPln(row.amount)}</p>)}
          {!!payoutQuote.items.length&&<Btn disabled={busy} onClick={()=>void run(async()=>{
            const result=await pinRequest<{batch:PayoutBatch|null}>("pay",{action:"payout-reserve",period,from,to,revision:payoutQuote.revision});
            setBatch(result.batch);setPayoutQuote(null);
          })}>Zarezerwuj paczkę wypłat</Btn>}
        </div>}
        {batch&&<div>
          <p>{batch.period} · {batch.result?.orderId??batch.id}</p>
          {batch.items.map(row=><p key={row.staffId}>
            {row.name} · {fmtPln(row.amount)} {batch.result?.items.find(item=>item.staffId===row.staffId)?.status==="paid"?"· wypłacono":
              batch.result?"· niewypłacone":"· oczekuje"}
          </p>)}
          {!batch.result&&<Btn disabled={busy} onClick={()=>void run(async()=>{
            const result=await pinRequest<{batch:PayoutBatch|null}>("pay",{action:"payout-send",id:batch.id});
            setBatch(result.batch);
            if(!result.batch?.result)setError("Wynik oczekuje na potwierdzenie. Ponów wysłanie tej samej paczki.");
          })}>Wyślij lub uzgodnij tę paczkę</Btn>}
        </div>}
      </details>
      {data.role==="owner"&&data.roleRates&&<details className="space-y-2">
        <summary className="cursor-pointer font-semibold">Stawki, premie, dodatki i kary</summary>
        {(["seller","manager"] as const).map(role=><Field key={role} label={role==="seller"?"Stawka kasjera (zł/h)":"Stawka menedżera (zł/h)"}>
          <Input inputMode="decimal" value={rates[role]} onChange={e=>setRates(previous=>({...previous,[role]:e.target.value}))}/>
        </Field>)}
        <Btn disabled={busy} onClick={()=>void run(async()=>{
          const seller=parsePln(rates.seller), manager=parsePln(rates.manager);
          if(seller===null||manager===null)throw Error("Podaj obie stawki.");
          await pinRequest("pay",{action:"rates",seller,manager,revision:data.payRevision});await refresh();
        })}>Zapisz stawki</Btn>
        <Field label="Pracownik"><select value={entry.staff} onChange={e=>setEntry(previous=>({...previous,staff:e.target.value}))}>
          <option value="">Wybierz pracownika</option>{data.rows.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select></Field>
        <Field label="Rodzaj korekty"><select value={entry.kind} onChange={e=>setEntry(previous=>({...previous,kind:e.target.value}))}>
          <option value="bonus">Premia</option><option value="allowance">Dodatek</option><option value="penalty">Kara</option>
        </select></Field>
        <Field label="Nazwa korekty"><Input value={entry.name} maxLength={80} onChange={e=>setEntry(previous=>({...previous,name:e.target.value}))}/></Field>
        <Field label="Kwota korekty (zł)"><Input inputMode="decimal" value={entry.amount} onChange={e=>setEntry(previous=>({...previous,amount:e.target.value}))}/></Field>
        <Btn disabled={busy||!entry.staff} onClick={()=>void run(async()=>{
          const amount=parsePln(entry.amount);
          if(amount===null||amount<=0)throw Error("Podaj dodatnią kwotę.");
          const values={...entry,amount};
          const payload=JSON.stringify(values);
          const operation=entryAttempt.current?.payload===payload?entryAttempt.current.operation:crypto.randomUUID();
          entryAttempt.current={payload,operation};
          await pinRequest("pay",{action:"add-adjustment",...values,operation});
          entryAttempt.current=null;
          setEntry(previous=>({...previous,name:"",amount:""}));
          await refresh();
        })}>Dodaj korektę</Btn>
        {data.entries?.map(adjustment=><p key={adjustment.id} className="flex items-center gap-2">
          {data.rows.find(row=>row.id===adjustment.staff_id)?.name??adjustment.staff_id} · {adjustment.name} ·
          {adjustment.kind==="penalty"?" −":" +"}{fmtPln(adjustment.amount)}
          <Btn size="sm" variant="secondary" disabled={busy} onClick={()=>void run(async()=>{
            if(!window.confirm("Wycofać korektę płac?"))return;
            await pinRequest("pay",{action:"remove-adjustment",id:adjustment.id});await refresh();
          })}>Wycofaj</Btn>
        </p>)}
      </details>}
      <Field label="Notatka lub powód odrzucenia"><Input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></Field>
      {data.reports.map(report=>{
        const hours=adjustments[report.id]??report.hours??[];
        return <div key={report.id} className="space-y-2 border-t py-2">
          <p>{new Date(report.closedAt).toLocaleString("pl-PL")} · {STATUS[report.status??""]??"—"}</p>
          {report.hours&&<details>
            <summary className="cursor-pointer">Korekta godzin</summary>
            {hours.map(row=><div key={row.id} className="grid grid-cols-2 gap-2 py-1">
              {(["regular","overtime"] as const).map(key=><Field key={key} label={row.name+" · "+(key==="regular"?"zwykłe":"nadgodziny")}>
                <Input type="number" step="0.01" min={0} max={48} value={row[key]} disabled={busy}
                  onChange={e=>setAdjustments(prev=>({...prev,[report.id]:hours.map(current=>current.id===row.id
                    ? {...current,[key]:Number(e.target.value)}:current)}))}/>
              </Field>)}
            </div>)}
          </details>}
          {(report.status==="draft"||report.status==="rejected")&&<Btn size="sm" disabled={busy} onClick={()=>void run(async()=>{
            const edited=adjustments[report.id];
            const changes=edited?{
              regular:Object.fromEntries(edited.map(row=>[row.id,row.regular])),
              overtime:Object.fromEntries(edited.map(row=>[row.id,row.overtime])),
            }:{};
            await pinRequest("pay",{action:"submit",shift:report.id,note,revision:report.revision,...changes});await refresh();
          })}>Oddaj raport</Btn>}
          {data.role==="owner"&&report.status==="submitted"&&(["approve","reject"] as const).map(action=><Btn key={action} size="sm"
            disabled={busy} onClick={()=>void run(async()=>{await pinRequest("pay",{action,shift:report.id,note,revision:report.revision});await refresh();})}>
            {action==="approve"?"Zatwierdź raport":"Odrzuć raport"}
          </Btn>)}
        </div>;
      })}
    </>}
  </details>;
}
