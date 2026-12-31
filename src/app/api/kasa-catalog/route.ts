import {NextRequest,NextResponse} from "next/server";
import {requestAllowed,rpc,sessionHash,useOnePin,validIdentifier} from "@/lib/kasa-pin-server";
import {categoryFromRow,productFromRow,discountFromRow} from "@/lib/supabase-backend";
import {workFromSnapshot,type WorkSnapshot} from "@/lib/kasa-work-server";

const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
function validate(condition:unknown):asserts condition {if(!condition)throw Error("Sprawdź dane katalogu.");}
function row(action:string,item:Record<string,unknown>){
 validate(item&&typeof item==="object"&&validIdentifier(item.id));
 if(action.startsWith("delete"))return {id:item.id};
 validate(typeof item.name==="string"&&item.name.trim().length>=2&&item.name.length<=150);
 const base={id:item.id,name:item.name.trim()};
 if(action==="products"){
   const {price,vat,categoryId,byWeight,barcode,image}=item;
   validate(Number.isSafeInteger(price)&&Number(price)>0&&Number(price)<=100000000&&["0","5","8","23","zw"].includes(String(vat)));
   validate(validIdentifier(categoryId)&&typeof byWeight==="boolean"&&(barcode==null||typeof barcode==="string"&&/^[-A-Za-z0-9]{1,64}$/.test(barcode)));
   validate(typeof image==="string"&&image.length<=150000&&(/^\/images\/[a-zA-Z0-9_./-]+$/.test(image)&&!image.includes("..")||/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(image)));
   return {...base,price,vat:String(vat),category_id:categoryId,by_weight:byWeight,unit:byWeight?"kg":"szt",barcode:barcode??null,image};
 }
 if(action==="categories"){
   validate(typeof item.emoji==="string"&&item.emoji.length<=12&&typeof item.color==="string"&&/^#[a-f0-9]{6}$/i.test(item.color)&&Number.isSafeInteger(item.order)&&Number(item.order)>=0&&Number(item.order)<=10000);
   return {...base,emoji:item.emoji,color:item.color,sort_order:item.order};
 }
 validate((item.type==="amount"||item.type==="percent")&&typeof item.value==="number"&&Number.isFinite(item.value)&&item.value>0&&
   (item.type==="amount"?Number.isSafeInteger(item.value)&&item.value<=100000000:item.value<=100));
 return {...base,type:item.type,value:item.value};
}

export async function POST(req:NextRequest){
 if(!useOnePin)return reply({error:"Tryb PIN wyłączony."},404);
 if(!requestAllowed(req))return reply({error:"Niedozwolone źródło żądania."},403);
 const token=sessionHash(req);
 if(!token)return reply({error:"Zaloguj się PIN-em."},401);
 try{
  const work=await rpc<WorkSnapshot|null>("kasa_pin_work_read",{p_token:token});
  if(!work||!["owner","manager"].includes(work.role)||(work.role==="manager"&&!(await workFromSnapshot(token,work).status()).maySell))return reply({error:"Brak dostępu do katalogu."},403);
  const source=await req.text();
  if(source.length>800000)return reply({error:"Za duże żądanie katalogowe."},413);
  const input=JSON.parse(source);
  if(input?.action==="list"){
    const data=await rpc<Record<"categories"|"products"|"discounts",Record<string,unknown>[]>|null>("kasa_pin_catalog_read",{p_token:token});
    if(!data)return reply({error:"Katalog niedostępny."},403);
    return reply({categories:data.categories.map(categoryFromRow),products:data.products.map(productFromRow),discounts:data.discounts.map(discountFromRow)});
  }
  validate(input&&["products","categories","discounts","deleteProduct","deleteCategory","deleteDiscount"].includes(input.action)&&
    Array.isArray(input.rows)&&input.rows.length>=1&&input.rows.length<=200);

  const rows=input.rows.map((value:Record<string,unknown>)=>row(input.action,value));
  const result=await rpc("kasa_pin_catalog_write",{p_token:token,p_work:work,p_action:input.action,p_rows:rows});
  if(result==="conflict")return reply({error:"Stan pracy się zmienił lub trwa rozliczenie płatności. Odśwież panel po zakończeniu płatności."},409);
  if(result!=="ok")return reply({error:"Brak dostępu do zapisu."},403);
  return reply({ok:true});
 }catch{
  return reply({error:"Nie udało się zapisać katalogu. Sprawdź pola, powiązania i kody produktów."},400);
 }
}
