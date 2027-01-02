import {manageLoyalty} from "@/lib/kasa-customer-server";
import {NextRequest,NextResponse} from "next/server";
import {requestAllowed,sessionHash,useOnePin,KasaStorageError} from "@/lib/kasa-pin-server";
import {bankCheckout,cardpayReceiptInfo,cardpayRefund,catalog,history,lookupCustomer,sale,SaleConflict,SaleDenied} from "@/lib/kasa-sale-server";

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(req:NextRequest){
  if(!useOnePin)return reply({error:"Tryb PIN wyłączony."},404);
  if(!requestAllowed(req))return reply({error:"Niedozwolone źródło żądania."},403);
  const token=sessionHash(req);
  if(!token)return reply({error:"Zaloguj się PIN-em."},401);
  const raw=await req.text();
  if(raw.length>32000)return reply({error:"Za duże żądanie."},413);
  try{
    const command=JSON.parse(raw);
    if(!command||typeof command!=="object"||Array.isArray(command))return reply({error:"Nieprawidłowe polecenie."},400);
    if(command.action==="catalog")return reply(await catalog(token));
    if(command.action==="history")return reply(await history(token));
    if(command.action==="customer")return reply(await lookupCustomer(token,command.number));
    if (["customers-list","customers-save","customers-remove"].includes(command.action))
      return reply(await manageLoyalty(token,command));
    if (["checkout-open","checkout-reserve","checkout-charge","checkout-status","checkout-cancel"].includes(command.action))
      return reply(await bankCheckout(token,command));
    if (command.action === "cardpay-info") return reply(await cardpayReceiptInfo(token, command.receiptId));
    if (command.action === "cardpay-refund") return reply(await cardpayRefund(token, command));
    return reply(await sale(token,command));
  }catch(e){
    if(e instanceof KasaStorageError)return reply({error:"Nie udało się ustalić wyniku zapisu. Ponów tę samą operację."},503);
    if(e instanceof SaleConflict)return reply({error:e.message},409);
    if(e instanceof SaleDenied)return reply({error:e.message},403);
    return reply({error:e instanceof Error?e.message:"Operacja nie powiodła się."},400);
  }
}
