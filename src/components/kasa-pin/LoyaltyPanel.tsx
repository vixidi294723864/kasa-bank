"use client";

import {useRef,useState} from "react";
import {Alert,Btn} from "@/components/ui";
import {CustomersPanel} from "@/components/pos/panels/CustomersPanel";
import type {Customer} from "@/lib/types";
import {pinRequest} from "./request";

export default function LoyaltyPanel({store,role}:{store:{id:string};role:"owner"|"manager"}){
  const [customers,setCustomers]=useState<Customer[]>([]);
  const [loaded,setLoaded]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const revisions=useRef(new Map<string,string>());
  async function refresh(){
    setError("");
    try{
      const loaded=await pinRequest<{customers:(Customer&{revision:string})[]}>("sale",{action:"customers-list"});
      revisions.current=new Map(loaded.customers.map(row=>[row.id,row.revision]));
      setCustomers(loaded.customers);
      setLoaded(true);
    }catch(e){
      setError(e instanceof Error?e.message:"Nie można pobrać listy klientów.");
    }
  }
  return <details className="space-y-2 rounded-xl border p-4">
    <summary className="cursor-pointer font-bold">Klienci programu lojalnościowego</summary>
    <Btn variant="secondary" onClick={()=>void refresh()}>Wczytaj listę klientów</Btn>
    {error&&<Alert tone="error">{error}</Alert>}
    {message&&<p role="status">{message}</p>}
    {loaded&&<CustomersPanel pos={{
      store,staff:{role},customers,setCustomers,toast:setMessage,
      backend:{
        async saveCustomer(row){
          const {revision}=await pinRequest<{revision:string|null}>("sale",{...row,action:"customers-save",revision:revisions.current.get(row.id)??null});
          if(revision)revisions.current.set(row.id,revision);
        },
        async deleteCustomer(id){
          await pinRequest("sale",{action:"customers-remove",id,revision:revisions.current.get(id)??null});
          revisions.current.delete(id);
        },
      },
    }}/>}
  </details>;
}
