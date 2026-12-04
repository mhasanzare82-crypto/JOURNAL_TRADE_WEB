const asciiDigits=value=>{const normalized=String(value??"").replace(/[۰-۹٠-٩]/g,char=>{const p="۰۱۲۳۴۵۶۷۸۹".indexOf(char);return String(p>=0?p:"٠١٢٣٤٥٦٧٨٩".indexOf(char))}).replace(/[٬]/g,"").replace(/[٫]/g,".");return normalized.includes(".")?normalized.replace(/,/g,""):normalized.replace(/,/g,".")};
export const num=v=>{const x=Number(asciiDigits(v));return Number.isFinite(x)?x:0};
export const fmt=(v,d=4)=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{maximumFractionDigits:d}):"—";
export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const norm=s=>String(s||"").toUpperCase().replace(/\.P$/,"").replace(/[\s/_-]/g,"").replace(/[^A-Z0-9]/g,"");
export const now=()=>new Date().toISOString();
export const dir=s=>s==="فروش"?-1:1;
export function priceShape(value,sourceText){
 const raw=String(sourceText??value??"").trim().replace(/,/g,"");
 if(!raw||!Number.isFinite(Number(raw)))return null;
 let text=raw.replace(/^[+-]/,"");
 if(/[eE]/.test(text)){
  const parts=text.toLowerCase().split("e"),exponent=Number(parts[1]),mantissa=parts[0].split("."),digits=mantissa.join(""),point=mantissa[0].length+exponent;
  text=point<=0?"0."+"0".repeat(-point)+digits:point>=digits.length?digits+"0".repeat(point-digits.length):digits.slice(0,point)+"."+digits.slice(point);
 }
 const parts=text.split("."),whole=(parts[0]||"0").replace(/^0+(?=\d)/,"")||"0",fraction=parts[1]||"",integerDigits=whole.length,fractionDigits=fraction.length;
 return {integerDigits,fractionDigits,key:"i"+integerDigits+"_d"+fractionDigits};
}
export function gross(t,p){return (p-num(t.entryPrice))*num(t.quantity)*dir(t.side)}
export function fees(t){return num(t.entryFee)+num(t.exitFee)+num(t.fundingFees)}
export function openNet(t){return gross(t,num(t.currentPrice))-fees(t)}
export function risk(t,p=num(t.entryPrice)){const x=num(t.stopLossPrice);if(!x||!p)return null;return (t.side==="فروش"?x>p:x<p)?Math.abs(x-p)*num(t.quantity):null}
export function reward(t,p=num(t.entryPrice)){const x=num(t.takeProfitPrice);if(!x||!p)return null;return (t.side==="فروش"?x<p:x>p)?Math.abs(x-p)*num(t.quantity):null}
export function ratio(t,p=num(t.entryPrice)){const a=risk(t,p),b=reward(t,p);return a>0&&b!==null?b/a:null}
export function ensureMarketCategoryState(S,norm){
 const current=S.settings.marketCategories&&typeof S.settings.marketCategories==="object"?S.settings.marketCategories:{};
 const groups=Array.isArray(current.groups)?current.groups:[];
 const validGroups=groups.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"&&item.name.trim()).map(item=>({id:item.id,name:item.name.trim(),color:/^#[0-9a-f]{6}$/i.test(item.color||"")?item.color:"#3985ff"}));
 const validIds=new Set(validGroups.map(item=>item.id)),assignments=current.assignments&&typeof current.assignments==="object"&&!Array.isArray(current.assignments)?current.assignments:{},cleanAssignments={};
 Object.entries(assignments).forEach(([symbol,id])=>{const key=norm(symbol);if(key&&validIds.has(id))cleanAssignments[key]=id});
 S.settings.marketCategories={groups:validGroups,assignments:cleanAssignments};
}
export function createPersistence({KEY,S,num,now,ensureMarketCategoryState}) {
 function persist(){
  localStorage.setItem(KEY,JSON.stringify({version:1,trades:S.trades,quotes:S.quotes,settings:S.settings,goals:S.goals,updatedAt:now()}));
 }
 function load(){
  try{
   const x=JSON.parse(localStorage.getItem(KEY)||"{}");
   if(Array.isArray(x.trades))S.trades=x.trades;
   if(Array.isArray(x.quotes))S.quotes=x.quotes.filter(q=>q&&q.symbol&&num(q.price)>0);
   S.settings=Object.assign(S.settings,x.settings||{});
   S.settings.precision=Math.max(0,Math.min(10,Number.isInteger(Number(S.settings.precision))?Number(S.settings.precision):2));
   S.settings.persianDigits=S.settings.persianDigits===true;
   if(!S.settings.precisionRules||typeof S.settings.precisionRules!=="object"||Array.isArray(S.settings.precisionRules))S.settings.precisionRules={};
   Object.keys(S.settings.precisionRules).forEach(key=>{
    const value=Number(S.settings.precisionRules[key]);
    if(!Number.isInteger(value)||value<0||value>10)delete S.settings.precisionRules[key];
    else S.settings.precisionRules[key]=value;
   });
   if(S.settings.interval===5)S.settings.interval=null;
   ensureMarketCategoryState();
   S.goals=Object.assign(S.goals,x.goals||{});
  }catch(e){console.warn(e)}
 }
 return {persist,load};
}
