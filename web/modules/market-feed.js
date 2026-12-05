import { createBybitFeed } from "./bybit-feed.js";
import { createLbankMarketFeed } from "./lbank-market-feed.js";
export function createMarketFeed(deps) {
 const { $, S, num, norm, now, persist, render, quote } = deps;
 const bybitFeed=createBybitFeed({now});
 const lbankFetch=window.marketDesktop&&typeof window.marketDesktop.fetchLbank==="function"
  ?window.marketDesktop.fetchLbank.bind(window.marketDesktop)
  :fetch.bind(window);
 const lbankFeed=createLbankMarketFeed({now,fetchAll:config=>window.LBankFeed.fetchAll({...config,fetchImpl:lbankFetch})});
 function effectiveRefreshMs(){const seconds=num(S.settings.interval);return (Number.isInteger(seconds)&&seconds>=1&&seconds<=3600?seconds:5)*1000}
 function scheduleRefresh(){if(S.timer)clearTimeout(S.timer);S.timer=setTimeout(refresh,effectiveRefreshMs())}
 function payload(x){if(Array.isArray(x))return x;for(const k of ["items","data","ticks","results"])if(Array.isArray(x?.[k]))return x[k];if(x?.symbol)return [x];return x&&typeof x==="object"?Object.values(x).filter(y=>y&&typeof y==="object"&&y.symbol):[]}
 function biquoteRows(x){if(Array.isArray(x))return x;for(const k of ["items","ticks","results"])if(Array.isArray(x?.[k]))return x[k];if(Array.isArray(x?.data))return x.data;const source=x?.data&&typeof x.data==="object"?x.data:x;if(source&&typeof source==="object"){if(source.symbol)return [source];return Object.entries(source).filter(([,v])=>v&&typeof v==="object").map(([key,value])=>({...value,symbol:value.symbol||value.name||key}))}return []}
 async function lbankRequest(path,body){return window.LBankFeed.request(path,body,{fetchImpl:lbankFetch})}
 async function getLbank(options){return lbankFeed.getLbank(options)}
 async function getBybit(options){return bybitFeed.getBybit(options)}
 async function getBiQuote(){
  const response=await fetch("https://biquote.io/api/active",{headers:{"Accept":"application/json"}});
  if(!response.ok)throw Error("BiQuote active HTTP "+response.status);
  const active=await response.json(),activeRows=Array.isArray(active)?active:payload(active);
  const symbols=[...new Set(activeRows.map(x=>String(x.name||x.symbol||"").trim()).filter(Boolean))];
  if(!symbols.length)throw Error("فهرست نمادهای فعال BiQuote خالی است");
  const metadata=new Map(activeRows.map(x=>[String(x.name||x.symbol||"").toUpperCase(),x])),batches=[];
  for(let i=0;i<symbols.length;i+=80)batches.push(symbols.slice(i,i+80));
  const responses=await Promise.all(batches.map(async batch=>{
   const params=new URLSearchParams();batch.forEach(symbol=>params.append("symbols",symbol));
   const res=await fetch("https://biquote.io/api/latest?"+params.toString(),{headers:{"Accept":"application/json"}});
   if(!res.ok)throw Error("BiQuote latest HTTP "+res.status);return biquoteRows(await res.json());
  }));
  return responses.flat().map(tick=>{
   const symbol=String(tick.symbol||tick.name||"").trim(),meta=metadata.get(symbol.toUpperCase())||{};
   const bid=num(tick.bid),ask=num(tick.ask),mid=num(tick.mid),last=tick.lastPrice??tick.last,price=mid||(bid>0&&ask>0?(bid+ask)/2:num(last));
   if(!symbol||price<=0)return null;
   const stamp=tick.timestamp||tick.lastQuoteAt||now(),parsed=Date.parse(stamp);
   return {symbol,description:tick.description||meta.description||symbol,source:"BiQuote",feedSource:tick.source||meta.source||"MT5",price,priceText:mid?String(tick.mid):String(bid>0&&ask>0?price:last??price),priceKind:mid?"Mid Price":(bid>0&&ask>0?"Bid/Ask Mid":"Last Price"),currency:symbol.endsWith("USD")?"USD":"—",updatedAt:Number.isFinite(parsed)?new Date(parsed).toISOString():now(),receivedAt:now(),status:String(tick.marketState||"open").toLowerCase()==="closed"?"Closed":tick.stale?"Stale":"Live"};
  }).filter(Boolean);
 }
 async function getCoinMarketCap(){
  const response=await fetch("https://pro-api.coinmarketcap.com/public-api/v3/cryptocurrency/listings/latest?start=1&limit=5000&convert=USD",{headers:{"Accept":"application/json"}});
  if(!response.ok){
   const error=Error("CoinMarketCap HTTP "+response.status);
   if(response.status===429){
    const retryAfter=Number(response.headers?.get?.("Retry-After"));
    const retryDate=Date.parse(response.headers?.get?.("Retry-After")||"");
    error.retryAfterMs=Number.isFinite(retryAfter)&&retryAfter>0?retryAfter*1000:
     (Number.isFinite(retryDate)?Math.max(0,retryDate-Date.now()):60000);
   }
   throw error;
  }
  const payload=await response.json();
  if(payload?.status?.error_code&&Number(payload.status.error_code)!==0)throw Error("CoinMarketCap API: "+String(payload.status.error_message||payload.status.error_code));
  const rows=Array.isArray(payload.data)?payload.data:[];if(!rows.length)throw Error("CoinMarketCap داده‌ای برنگرداند");
  const counts=new Map();rows.forEach(a=>{const s=String(a.symbol||"").trim().toUpperCase();if(s)counts.set(s,(counts.get(s)||0)+1)});
  return rows.filter(a=>{const s=String(a.symbol||"").trim().toUpperCase();return s&&counts.get(s)===1}).map(asset=>{
   const symbol=String(asset.symbol).trim().toUpperCase(),usd=asset.quote?.USD||{},price=Number(usd.price);
   if(!Number.isFinite(price)||price<=0)return null;
   const stamp=usd.last_updated||asset.last_updated||now(),parsed=Date.parse(stamp);
   return {symbol,description:asset.name||symbol,source:"CoinMarketCap",price,priceText:String(usd.price),priceKind:"USD Spot Reference",currency:"USD",change1hPct:Number.isFinite(Number(usd.percent_change_1h))?Number(usd.percent_change_1h):null,change24hPct:Number.isFinite(Number(usd.percent_change_24h))?Number(usd.percent_change_24h):null,updatedAt:Number.isFinite(parsed)?new Date(parsed).toISOString():now(),receivedAt:now(),status:"Live",cmcId:asset.id};
  }).filter(Boolean);
 }
 let cmcCache={data:null,expiresAt:0,promise:null,nextAllowedAt:0,failures:0,lastError:""};
 async function getCoinMarketCapCached(){
  const time=Date.now();
  if(cmcCache.data&&time<cmcCache.expiresAt)return cmcCache.data;
  if(cmcCache.promise)return cmcCache.promise;
  if(time<cmcCache.nextAllowedAt){
   if(cmcCache.data)return cmcCache.data;
   throw Error("CoinMarketCap موقتاً در وقفه محافظتی است؛ تلاش بعدی پس از "+Math.ceil((cmcCache.nextAllowedAt-time)/1000)+" ثانیه انجام می‌شود. "+cmcCache.lastError);
  }
  const promise=getCoinMarketCap().then(data=>{
   cmcCache={data,expiresAt:Date.now()+300000,promise:null,nextAllowedAt:0,failures:0,lastError:""};
   return data;
  }).catch(error=>{
   const failures=cmcCache.failures+1;
   const backoff=error.retryAfterMs||Math.min(15*60*1000,Math.max(15000,60000*Math.pow(2,Math.min(failures-1,4))));
   cmcCache={...cmcCache,promise:null,failures,nextAllowedAt:Date.now()+backoff,lastError:error.message||String(error)};
   if(cmcCache.data)return cmcCache.data;
   throw error;
  });
  cmcCache.promise=promise;
  return promise;
 }
 async function refresh(){
  if(S.busy)return;S.busy=true;
  try{
   const [bybitResult,lbankResult,biquoteResult,cmcResult]=await Promise.allSettled([getBybit(),getLbank(),getBiQuote(),getCoinMarketCapCached()]);
   if(bybitResult.status==="fulfilled")S.bybitQuotes=bybitResult.value;else console.error("Bybit refresh failed:",bybitResult.reason);
   if(lbankResult.status==="fulfilled"){S.lbankQuotes=lbankResult.value;S.lbankSymbols=S.lbankQuotes.map(q=>q.symbol);S.lbankLastSuccessAt=Date.now();S.lbankFailures=0;S.lbankError=""}else{S.lbankFailures++;S.lbankError=lbankResult.reason?.message||"دریافت قیمت از LBank ناموفق بود";console.error("LBank refresh failed:",lbankResult.reason)}
   if(biquoteResult.status==="fulfilled")S.biquoteQuotes=biquoteResult.value;else console.error("BiQuote refresh failed:",biquoteResult.reason);
   if(cmcResult.status==="fulfilled")S.coinMarketCapQuotes=cmcResult.value;else console.error("CoinMarketCap refresh failed:",cmcResult.reason);
   S.quotes=[...(S.bybitQuotes||[]),...(S.lbankQuotes||[]),...(S.biquoteQuotes||[]),...(S.coinMarketCapQuotes||[])].sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
   S.trades.filter(t=>t.status==="باز").forEach(t=>{const q=quote(t.symbol);if(q){t.currentPrice=q.price;t.priceUpdatedAt=q.updatedAt;t.priceSource=q.source+" / "+(q.priceKind||"Price")}});
   persist();render();
   $("status").textContent=["Bybit "+(bybitResult.status==="fulfilled"?"✓ ("+(S.bybitQuotes||[]).length+")":"✕ ("+(bybitResult.reason?.message||"خطای نامشخص")+")"),"LBank "+(lbankResult.status==="fulfilled"?"✓ ("+S.lbankQuotes.length+")":"✕ ("+S.lbankError+")"),"BiQuote "+(biquoteResult.status==="fulfilled"?"✓ ("+S.biquoteQuotes.length+")":"✕ ("+(biquoteResult.reason?.message||"خطای نامشخص")+")"),"CoinMarketCap "+(cmcResult.status==="fulfilled"?"✓ ("+S.coinMarketCapQuotes.length+")":"✕ ("+(cmcResult.reason?.message||"خطای نامشخص")+")")].join(" · ");
  }catch(error){console.error("Price refresh failed:",error);$("status").textContent="به‌روزرسانی قیمت‌ها با خطا مواجه شد: "+(error.message||error)}
  finally{S.busy=false;scheduleRefresh()}
 }
 return {lbankRequest,getBybit,getLbank,getBiQuote,getCoinMarketCap,getCoinMarketCapCached,refresh,scheduleRefresh,effectiveRefreshMs};
}
