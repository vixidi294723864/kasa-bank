import {randomInt,randomUUID} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {requestAllowed,rpc,sessionHash,useOnePin} from "@/lib/kasa-pin-server";

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export async function POST(req:NextRequest){
  if(!useOnePin)return reply({error:"Tryb PIN jest wyłączony."},404);
  if(!requestAllowed(req))return reply({error:"Niedozwolone źródło żądania."},403);
  const token=sessionHash(req);
  if(!token)return reply({error:"Zaloguj się PIN-em."},401);
  const input=await req.json().catch(()=>null);
  const action=input?.action;
  if(!["open","join","send","poll","close"].includes(action)||
     (action==="join"&&(typeof input.code!=="string"||!/^\d{6}$/.test(input.code)))||
     (["send","poll","close"].includes(action)&&(typeof input.pair!=="string"||!uuid.test(input.pair)))||
     (action==="send"&&(typeof input.event!=="string"||!uuid.test(input.event)||typeof input.barcode!=="string"||!/^[-A-Za-z0-9]{1,64}$/.test(input.barcode)))||
     (action==="poll"&&(!Number.isSafeInteger(input.after)||input.after<0)))return reply({error:"Nieprawidłowe polecenie."},400);
  try{
    const result=await rpc<{status:string}>("kasa_pin_scan",{
      p_token:token,p_action:action,p_pair:action==="open"?randomUUID():input.pair??null,
      p_code:action==="open"?String(randomInt(0,1000000)).padStart(6,"0"):input.code??null,
      p_event:input.event??null,p_barcode:input.barcode??null,p_after:input.after??0,
    });
    if(result.status==="limit")return reply({error:"Limit połączenia. Zamknij i otwórz parowanie ponownie."},429);
    if(result.status!=="ok")return reply({error:"Parowanie niedostępne dla tej sesji. Zaloguj tę samą osobę na obu urządzeniach."},403);
    return reply(result);
  }catch{return reply({error:"Skaner chwilowo niedostępny."},503);}
}
