import {NextRequest,NextResponse} from "next/server";
import {overtime} from "@/lib/kasa-overtime-server";
import {PayConflict,PayDenied} from "@/lib/kasa-pay-server";
import {KasaStorageError,requestAllowed,sessionHash,useOnePin} from "@/lib/kasa-pin-server";

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(req:NextRequest){
 if(!useOnePin)return reply({error:"Tryb PIN wyłączony."},404);
 if(!requestAllowed(req))return reply({error:"Niedozwolone źródło żądania."},403);
 const token=sessionHash(req);
 if(!token)return reply({error:"Zaloguj się PIN-em."},401);
 try{
   const body=await req.json();
   if(!body||typeof body!=="object"||Array.isArray(body))return reply({error:"Nieprawidłowy dokument."},400);
   return reply(await overtime(token,body));
 }catch(error){
   if(error instanceof KasaStorageError)return reply({error:"Ponów tę samą operację."},503);
   if(error instanceof PayDenied)return reply({error:error.message},403);
   if(error instanceof PayConflict)return reply({error:error.message},409);
   return reply({error:error instanceof Error?error.message:"Operacja nie powiodła się."},400);
 }
}
