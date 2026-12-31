import {payout} from "@/lib/kasa-payout-server";
import {NextRequest,NextResponse} from "next/server";
import {editPay, readyToReply, payroll, reportOperation, PayConflict, PayDenied} from "@/lib/kasa-pay-server";
import {requestAllowed,sessionHash,useOnePin,KasaStorageError} from "@/lib/kasa-pin-server";

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(req:NextRequest){
 if(!useOnePin)return reply({error:"Tryb PIN wyłączony."},404);
 if(!requestAllowed(req))return reply({error:"Niedozwolone źródło żądania."},403);
 const token=sessionHash(req);
 if(!token)return reply({error:"Zaloguj się PIN-em."},401);
 try{
   const body=await req.json();
   const state=await readyToReply(token);
   if(["payout-open","payout-quote","payout-reserve","payout-send"].includes(body?.action))
     return reply(await payout(token,state,body));
   if(body?.action==="summary")return reply(payroll(state,body));
   if(["submit","approve","reject"].includes(body?.action)){
     await reportOperation(token,state,body);
     return reply({ok:true});
   }
   if(["rates","add-adjustment","remove-adjustment"].includes(body?.action)){
     await editPay(token,state,body);
     return reply({ok:true});
   }
   return reply({error:"Nieznana operacja."},400);
 }catch(error){
   if(error instanceof KasaStorageError)return reply({error:"Stan zapisu wymaga ponownego sprawdzenia."},503);
   if(error instanceof PayDenied)return reply({error:error.message},403);
   if(error instanceof PayConflict)return reply({error:error.message},409);
   return reply({error:error instanceof Error?error.message:"Operacja nie powiodła się."},400);
 }
}
