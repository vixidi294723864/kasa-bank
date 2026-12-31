"use client";
import {useRef,useState} from "react";
import {Alert,Btn,Field,Input} from "@/components/ui";
import {useZxingScanner} from "@/lib/use-zxing";
import {pinRequest} from "./request";

export default function SecureScanner(){
 const [pair,setPair]=useState("");
 const [code,setCode]=useState("");
 const [manual,setManual]=useState("");
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const video=useRef<HTMLVideoElement>(null);
 const pending=useRef(false);
 const previous=useRef({code:"",time:0});
 async function send(raw:string){
   const barcode=raw.trim();
   if (!pair||pending.current||!/^[-A-Za-z0-9]{1,64}$/.test(barcode)) return;
   if(previous.current.code===barcode&&Date.now()-previous.current.time<1200)return;
   previous.current={code:barcode,time:Date.now()};
   const payload={action:"send",pair,event:crypto.randomUUID(),barcode};
   setError("");pending.current=true;
   try{
     await pinRequest("scan",payload).catch(()=>pinRequest("scan",payload));
     setMessage("Przesłano "+barcode);setManual("");
   }catch(e){setError(e instanceof Error?e.message:"Nie udało się przesłać kodu.");}
   finally{pending.current=false;}
 }
 const camera=useZxingScanner(video,raw=>void send(raw));
 return <div className="space-y-3 rounded-xl border p-4">
   {error&&<Alert tone="error">{error}</Alert>}
   {message&&<Alert tone="info">{message}</Alert>}
   {!pair?<form className="space-y-3" onSubmit={e=>{
      e.preventDefault();setError("");
      void pinRequest<{pair:string}>("scan",{action:"join",code}).then(result=>setPair(result.pair)).catch(e=>setError(e.message));
   }}>
     <Field label="Kod parowania z kasy"><Input value={code} inputMode="numeric" pattern="[0-9]{6}" required
       onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))}/></Field>
     <Btn>Połącz z kasą</Btn>
   </form>:<>
     <video ref={video} muted playsInline className={camera.running?"w-full rounded-xl":"hidden"} />
     <Btn variant="secondary" onClick={()=>camera.running?camera.stop():void camera.start()}>{camera.running?"Wyłącz kamerę":"Włącz kamerę"}</Btn>
     {camera.error&&<Alert tone="error">{camera.error}</Alert>}
     <form onSubmit={e=>{e.preventDefault();void send(manual);}}>
       <Field label="Kod produktu"><Input value={manual} onChange={e=>setManual(e.target.value)} required /></Field>
       <Btn>Wyślij kod</Btn>
     </form>
     <Btn variant="secondary" onClick={()=>{camera.stop();setPair("");setCode("");setMessage("");}}>Rozłącz</Btn>
   </>}
 </div>;
}
