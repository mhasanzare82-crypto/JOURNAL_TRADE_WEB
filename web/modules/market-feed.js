import { createBybitFeed } from "./bybit-feed.js";
import { createLbankMarketFeed } from "./lbank-market-feed.js";
export function createMarketFeed(deps) {
 const { $, S, num, norm, now, persist, render, quote } = deps;
 const bybitFeed=createBybitFeed({now});
 const lbankFeed=createLbankMarketFeed({now});
 function effectiveRefreshMs(){const seconds=num(S.settings.interval);return (Number.isInteger(seconds)&&seconds>=1&&seconds<=3600?seconds:5)*1000}
 function scheduleRefresh(){if(S.timer)clearTimeout(S.timer);S.timer=setTimeout(refresh,effectiveRefreshMs())}
 function payload(x){if(Array.isArray(x))return x;for(const k of ["items","data","ticks","results"])if(Array.isArray(x?.[k]))return x[k];if(x?.symbol)return [x];return x&&typeof x==="object"?Object.values(x).filter(y=>y&&typeof y==="object"&&y.symbol):[]}
 function biquoteRows(x){if(Array.isArray(x))return x;for(const k of ["items","ticks","results"])if(Array.isArray(x[k]))return x[k];if(Array.isArray(x?.data))return x.data;const source=x?.data&&typeof x.data==="object"?x.data:x;if(source&&typeof source==="object"){if(source.symbol)return [source];return Object.entries(source).filter(([,v])=>v&&typeof v==="object").map(([key,value])=>({...value,symbol:value.symbol||value.name||key}))}return []}
 async function getBiQuote(){
  const activeResponse=await fetch("https://biquote.io/api/active",{headers:{"Accept":"application/json"}});
  if(!activeResponse.ok)throw Error("BiQuote active HTTP "+activeResponse.status);
  const active=await activeResponse.json(),activeRows=Array.isArray(active)?active:payload(active);
  const symbols=[...new Set(activeRows.map(x=>String(x.name||x.symbol||"").trim()).filter(Boolean))];
  if(!symbols.length)throw Error("فهرست نمادهای فعال BiQuote خالی است");
  const metadata=new Map(activeRows.map(x=>[String(x.name||x.symbol||"").toUpperCase(),x])),batches=[];
  for(let i=0;i<symbols.length;i+=80)batches.push(symbols.slice(i,i+80));
  const responses=await Promise.all(batches.map(async batch=>{
   const params=new URLSearchParams();batch.forEach(symbol=>params.append("symbols",symbol));
   const response=await fetch("https://biquote.io/api/latest?"+params.toString(),{headers:{"Accept":"application/json"}});
   if(!response.ok)throw Error("BiQuote latest HTTP "+response.status);return biquoteRows(await response.json());
  }));
  return responses.flat().map(tick=>{
   const symbol=String(tick.symbol||tick.name||"").trim(),meta=metadata.get(symbol.toUpperCase())||{};
   const bid=num(tick.bid),ask=num(tick.ask),mid=num(tick.mid),last=tick.lastPrice??tick.last,price=mid||(bid>0&&ask>0?(bid+ask)/2:num(last));
   if(!symbol||price<=0)return null;
   const stamp=tick.timestamp||tick.lastQuoteAt||now(),parsed=Date.parse(stamp);
   return {symbol,description:tick.description||meta.description||symbol,source:"BiQuote",feedSource:tick.source||meta.source||"MT5",price,priceText:mid?String(tick.mid):String(bid>0&&ask>0?price:last??price),priceKind:mid?"Mid Price":(bid>0&&ask>0?"Bid/Ask Mid":"Last Price"),currency:symbol.endsWith("USD")?"USD":"—",updatedAt:Number.isFinite(parsed)?new Date(parsed).toISOString():now(),receivedAt:now(),status:String(tick.marketState||"open").toLowerCase()==="closed"?"Closed":tick.stale?"Stale":"Live"};
  }).filter(Boolean);
 }
 async function refresh(){
  if(S.busy)return;S.busy=true;
  try{
   const [bybitResult,lbankResult,biquoteResult]=await Promise.allSettled([bybitFeed.getBybit(),lbankFeed.getLbank(),getBiQuote()]);
   const cache=new Map(S.quotes.filter(q=>q&&!(bybitResult.status==="fulfilled"&&q.source==="Bybit")&&!(lbankResult.status==="fulfilled"&&(q.source==="LBank Perpetual"||q.source==="LBank"))&&!(biquoteResult.status==="fulfilled"&&q.source==="BiQuote")).map(q=>[q.source+"|"+norm(q.symbol),q]));
   if(bybitResult.status==="fulfilled")bybitResult.value.forEach(q=>cache.set(q.source+"|"+norm(q.symbol),q));
   else console.error("Bybit price refresh failed:",bybitResult.reason);
   if(lbankResult.status==="fulfilled")lbankResult.value.forEach(q=>cache.set(q.source+"|"+norm(q.symbol),q));
   else console.error("LBank price refresh failed:",lbankResult.reason);
   if(biquoteResult.status==="fulfilled")biquoteResult.value.forEach(q=>cache.set(q.source+"|"+norm(q.symbol),q));
   else console.error("BiQuote price refresh failed:",biquoteResult.reason);
   S.quotes=[...cache.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
   S.trades.filter(t=>t.status==="باز").forEach(t=>{const q=quote(t.symbol);if(q){t.currentPrice=q.price;t.priceUpdatedAt=q.updatedAt;t.priceSource=q.source+" / "+(q.priceKind||"Price")}});
   persist();render();
   const bybitText=bybitResult.status==="fulfilled"?"Bybit ✓ ("+bybitResult.value.length+" نماد)":"Bybit ✕ ("+(bybitResult.reason?.message||"خطای دریافت")+")";
   const lbankText=lbankResult.status==="fulfilled"?"LBank ✓ ("+lbankResult.value.length+" نماد)":"LBank ✕ ("+(lbankResult.reason?.message||"خطای دریافت")+")";
   const biquoteText=biquoteResult.status==="fulfilled"?"BiQuote ✓ ("+biquoteResult.value.length+" نماد)":"BiQuote ✕ ("+(biquoteResult.reason?.message||"خطای دریافت")+")";
   $("status").textContent=bybitText+" · "+lbankText+" · "+biquoteText;
  }catch(error){console.error("Price refresh failed:",error);$("status").textContent="به‌روزرسانی قیمت‌ها با خطا مواجه شد: "+(error.message||error)}
  finally{S.busy=false;scheduleRefresh()}
 }
 return {getBybit:bybitFeed.getBybit,getLbank:lbankFeed.getLbank,getBiQuote,refresh,scheduleRefresh,effectiveRefreshMs};
}
