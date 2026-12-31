"use client";

import {useEffect,useRef,useState} from "react";
import {Alert,Btn,Card,Field,Input} from "@/components/ui";
import {PaymentModal,ReceiptModal,type PaymentResult} from "@/components/pos/SaleModals2";
import {fmtPln} from "@/lib/money";
import {refundableQty} from "@/lib/cart";
import type {Coupon,Customer,Discount,Product,Receipt,Store} from "@/lib/types";
import {pinRequest} from "./request";

type Catalog={ products:Product[];discounts:Discount[];pointsPercent:number };
type Pending={action:"sale"|"refund";operation:string;[k:string]:unknown};
export default function SecureSale({shop}:{shop:{id:string;name:string;address:string;paper_width:number}}){
  const [catalog,setCatalog]=useState<Catalog>();
  const [query,setQuery]=useState("");
  const [quantities,setQuantities]=useState<Record<string,number>>({});
  const [discountIds,setDiscountIds]=useState<string[]>([]);
  const [customer,setCustomer]=useState<Customer|null>(null);
  const [customerNumber,setCustomerNumber]=useState("");
  const [coupons,setCoupons]=useState<Coupon[]>([]);
  const [coupon,setCoupon]=useState("");
  const [quote,setQuote]=useState<number|null>(null);
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [history,setHistory]=useState<Receipt[]>([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [unresolved,setUnresolved]=useState(false);
  const [picks,setPicks]=useState<Record<number,number>>({});
  const pending=useRef<Pending|null>(null);
  const [pair,setPair]=useState<{pair:string;code:string}>();
  const cursor=useRef(0);
  const paused=useRef(false);
  paused.current=busy||unresolved||quote!==null||receipt!==null;
  useEffect(()=>{
    if(!pair||!catalog)return;
    let mounted=true,fetching=false;
    const timer=setInterval(async()=>{
      if(fetching)return;
      fetching=true;
      try{
        const result=await pinRequest<{events:{id:number;barcode:string}[]}>("scan",{action:"poll",pair:pair.pair,after:cursor.current});
        if(!mounted)return;
        for(const event of result.events){
          if(event.id<=cursor.current)continue;
          cursor.current=event.id;
          if(paused.current)continue;
          const product=catalog.products.find(p=>p.barcode===event.barcode);
          if(!product){setError("Nie znaleziono produktu o tym kodzie.");continue;}
          if(product.byWeight){
            setQuery(event.barcode);
            setError("Produkt na wagę. Wprowadź ilość w kasie.");
            continue;
          }
          setQuantities(q=>({...q,[product.id]:(q[product.id]??0)+1}));
        }
      }catch(e){if(mounted){setPair(undefined);setError(e instanceof Error?e.message:"Parowanie przerwane.");}}
      finally{fetching=false;}
    },1000);
    return ()=>{mounted=false;clearInterval(timer);};
  },[pair,catalog]);
  useEffect(()=>{void pinRequest<Catalog>("sale",{action:"catalog"}).then(setCatalog).catch(e=>setError(e.message));},[]);
  const basket={lines:Object.entries(quantities).filter(([,q])=>q>0).map(([productId,qty])=>({productId,qty})),
    discountIds,customerId:customer?.id??null,couponId:coupon||null};
  const store:Store={id:shop.id,name:shop.name,address:shop.address,paperWidth:shop.paper_width===80?80:58,
    pointsPercent:catalog?.pointsPercent??0,login:"",passwordHash:"",blocked:false,createdAt:"",receiptCounter:0};
  async function run(fn:()=>Promise<void>){
    setBusy(true);setError("");
    try{await fn();}catch(e){setError(e instanceof Error?e.message:"Operacja nie powiodła się.");}
    finally{setBusy(false);}
  }
  async function send(command:Pending){
    const first=!pending.current;
    const active=pending.current??command;
    pending.current=active;
    try{
      const result=await pinRequest<{receipt:Receipt}>("sale",active);
      pending.current=null;setUnresolved(false);setReceipt(result.receipt);setPicks({});setQuote(null);
      if(active.action==="sale"){setQuantities({});setDiscountIds([]);setCoupon("");setCustomer(null);}
    }catch(e){
      if(first&&e instanceof Error&&"status" in e&&e.status===400){
        pending.current=null;setQuote(null);
      } else setUnresolved(true);
      throw e;
    }
  }
  async function confirm(result:PaymentResult){
    const next={...basket,action:"sale" as const,operation:crypto.randomUUID(),pointsCents:Math.round(result.pointsUsed*100),
      expectedTotal:Math.max(0,(quote??0)-Math.round(result.pointsUsed*100)),method:result.method,cashGiven:result.cashGiven};
    await send(next);
  }
  const visible=catalog?.products.filter(p=>p.name.toLowerCase().includes(query.toLowerCase())||p.barcode?.includes(query)).slice(0,40)??[];
  return <Card className="space-y-4 p-4">
    <h2 className="text-xl font-bold">Sprzedaż</h2>
    {error&&<Alert tone="error">{error}</Alert>}
    {unresolved&&<Alert tone="info">Stan operacji wymaga sprawdzenia. Ponowienie używa tego samego identyfikatora.</Alert>}
    {unresolved&&<Btn disabled={busy} onClick={()=>void run(async()=>{if(pending.current)await send(pending.current);})}>Ponów tę samą operację</Btn>}
    {pair?<p>Kod parowania <strong>{pair.code}</strong> · wpisz na drugim urządzeniu po zalogowaniu tym samym PIN-em.
      <Btn variant="secondary" onClick={()=>void run(async()=>{await pinRequest("scan",{action:"close",pair:pair.pair});setPair(undefined);})}>Zamknij parowanie</Btn>
    </p>:<Btn variant="secondary" disabled={busy||unresolved} onClick={()=>void run(async()=>{
      cursor.current=0;setPair(await pinRequest<{pair:string;code:string}>("scan",{action:"open"}));
    })}>Połącz skaner</Btn>}
    <Field label="Szukaj produktu lub kodu"><Input value={query} onChange={e=>setQuery(e.target.value)} /></Field>
    <div className="grid max-h-72 grid-cols-2 gap-2 overflow-auto">
      {visible.map(p=><button type="button" key={p.id} disabled={busy||unresolved} className="rounded-xl border p-2 text-left"
        onClick={()=>setQuantities(q=>({...q,[p.id]:Math.round(((q[p.id]??0)+(p.byWeight?0.1:1))*1000)/1000}))}>{p.name}<br/>{fmtPln(p.price)} / {p.unit}</button>)}
    </div>
    <div className="space-y-1">
      {basket.lines.map(l=>{const p=catalog?.products.find(p=>p.id===l.productId);return <Field key={l.productId} label={p?.name??l.productId}>
        <Input disabled={unresolved||busy} type="number" min={0} max={999} step={p?.byWeight?0.001:1} value={l.qty}
          onChange={e=>setQuantities(q=>({...q,[l.productId]:Number(e.target.value)}))}/>
      </Field>;})}
    </div>
    <Field label="Numer karty klienta"><Input value={customerNumber} onChange={e=>setCustomerNumber(e.target.value)} /></Field>
    <Btn variant="secondary" disabled={busy||unresolved} onClick={()=>void run(async()=>{
      const result=await pinRequest<{customer:Customer;coupons:Coupon[]}>("sale",{action:"customer",number:customerNumber});
      setCustomer(result.customer);setCoupons(result.coupons);setCoupon("");
    })}>Wczytaj kartę</Btn>
    {customer&&<p>{customer.firstName} {customer.lastName} · {customer.points} pkt</p>}
    {customer&&coupons.length>0&&<Field label="Kupon"><select value={coupon} onChange={e=>setCoupon(e.target.value)}>
      <option value="">Bez kuponu</option>{coupons.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
    </select></Field>}
    {catalog?.discounts.map(d=><label key={d.id} className="block"><input type="checkbox" checked={discountIds.includes(d.id)} onChange={e=>setDiscountIds(ids=>e.target.checked?[...ids,d.id]:ids.filter(x=>x!==d.id))} /> {d.name}</label>)}
    <div className="flex flex-wrap gap-2">
      <Btn disabled={busy||unresolved||!basket.lines.length} onClick={()=>void run(async()=>setQuote((await pinRequest<{total:number}>("sale",{...basket,action:"quote"})).total))}>Do płatności</Btn>
      <Btn variant="secondary" disabled={busy||unresolved} onClick={()=>{setQuantities({});setDiscountIds([]);setCoupon("");setCustomer(null);}}>Anuluj koszyk</Btn>
      <Btn variant="secondary" disabled={busy||unresolved} onClick={()=>void run(async()=>setHistory((await pinRequest<{receipts:Receipt[]}>("sale",{action:"history"})).receipts))}>Ostatnie paragony</Btn>
    </div>
    {history.map(r=><button className="block underline" key={r.id} disabled={unresolved} onClick={()=>{setReceipt(r);setPicks({});}}>{r.number} · {fmtPln(r.total)}</button>)}
    {quote!==null&&!unresolved&&<PaymentModal total={quote} customer={customer} pointsPercent={catalog?.pointsPercent??0}
      bankEnabled={false} onConfirm={confirm} onClose={()=>{if(!pending.current)setQuote(null);}} />}
    {receipt&&<ReceiptModal receipt={receipt} store={store} onClose={()=>{if(!pending.current)setReceipt(null);}}>
      {receipt.items.map((item,i)=>refundableQty(item)>0&&<Field key={i} label={"Zwrot: "+item.name}>
        <Input type="number" min={0} max={refundableQty(item)} step={item.byWeight?0.001:1} value={picks[i]??0}
          disabled={unresolved||busy} onChange={e=>setPicks(p=>({...p,[i]:Number(e.target.value)}))}/>
      </Field>)}
      {error&&<Alert tone="error">{error}</Alert>}
      {unresolved?<Btn disabled={busy} onClick={()=>void run(async()=>{if(pending.current)await send(pending.current);})}>Ponów tę samą operację</Btn>:
        (["cash","points"] as const).filter(method=>method==="cash"||receipt.customerId).map(method=><Btn key={method}
          disabled={busy||!Object.values(picks).some(q=>q>0)} onClick={()=>void run(()=>send({action:"refund",operation:crypto.randomUUID(),receiptId:receipt.id,
            picks:Object.fromEntries(Object.entries(picks).filter(([,q])=>q>0)),method}))}>
          {method==="cash"?"Zwróć gotówkę":"Zwróć punkty"}
        </Btn>)}
    </ReceiptModal>}
  </Card>;
}
