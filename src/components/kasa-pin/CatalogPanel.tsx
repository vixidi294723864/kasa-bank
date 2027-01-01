"use client";
import {useMemo,useState} from "react";
import {ProductsPanel} from "@/components/pos/panels/ProductsPanel";
import {Alert,Btn,Input} from "@/components/ui";
import type {Category,Discount,Product,Role,Store} from "@/lib/types";
import {pinRequest} from "./request";

export default function CatalogPanel({shop,role}:{shop:{id:string;name:string;address:string;paper_width:number};role:Role}){
 const [products,setProducts]=useState<Product[]>([]);
 const [categories,setCategories]=useState<Category[]>([]);
 const [discounts,setDiscounts]=useState<Discount[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [message,setMessage]=useState("");
 const [error,setError]=useState("");
 const store:Store={id:shop.id,name:shop.name,address:shop.address,paperWidth:shop.paper_width===80?80:58,
   login:"",passwordHash:"",blocked:false,createdAt:"",pointsPercent:0,receiptCounter:0};
 async function load(){
   const data=await pinRequest<{products:Product[];categories:Category[];discounts:Discount[]}>("catalog",{action:"list"});
   setProducts(data.products);setCategories(data.categories);setDiscounts(data.discounts);setLoaded(true);
 }
 const backend=useMemo(()=>{
   const write=async(action:string,rows:object[])=>{await pinRequest("catalog",{action,rows});};
   return {
     saveProduct:(p:Product)=>write("products",[p]),deleteProduct:(id:string)=>write("deleteProduct",[{id}]),
     saveCategory:(c:Category)=>write("categories",[c]),saveCategories:(rows:Category[])=>write("categories",rows),
     deleteCategory:(id:string)=>write("deleteCategory",[{id}]),
     saveDiscount:(d:Discount)=>write("discounts",[d]),deleteDiscount:(id:string)=>write("deleteDiscount",[{id}]),
   };
 },[]);
 function exportProducts(){
   const content=products.map(({id,name,price,vat,categoryId,byWeight,barcode,image})=>({id,name,price,vat,categoryId,byWeight,barcode,image}));
   const url=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:"application/json"}));
   const download=document.createElement("a");download.href=url;download.download="produkty-kasy.json";download.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <details className="space-y-3 rounded-xl border p-4">
   <summary className="cursor-pointer font-bold">Katalog produktów</summary>
   <Btn variant="secondary" onClick={()=>void load().catch(e=>setError(e.message))}>Wczytaj katalog</Btn>
   {message&&<Alert tone="info">{message}</Alert>}
   {error&&<Alert tone="error">{error}</Alert>}
   {loaded&&<>
     <ProductsPanel pos={{store,staff:{role},backend,products,setProducts,categories,setCategories,discounts,setDiscounts,toast:setMessage}} />
     <Btn variant="secondary" onClick={exportProducts}>Eksportuj produkty JSON</Btn>
     <label className="block text-sm">Import produktów do istniejących kategorii
       <Input type="file" accept="application/json,.json" onChange={e=>{
        const file=e.target.files?.[0];e.currentTarget.value="";
        if(!file)return;
        setError("");
        if(file.size>750000){setError("Plik jest zbyt duży.");return;}
        void (async()=>{
          const rows=JSON.parse(await file.text());
          if(!Array.isArray(rows)||rows.length===0||rows.length>200)throw Error("Plik powinien zawierać od 1 do 200 produktów.");
          await pinRequest("catalog",{action:"products",rows});
          await load();setMessage("Zapisano produkty.");
        })().catch(err=>setError(err.message));
       }}/>
     </label>
   </>}
 </details>;
}
