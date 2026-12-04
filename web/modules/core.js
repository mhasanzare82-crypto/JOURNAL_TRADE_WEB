export const num=v=>{const x=Number(String(v??"").replace(/,/g,""));return Number.isFinite(x)?x:0};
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
