import { createPublicMarketProviders } from "./market-providers.js";

export function createMarketFeed(deps) {
 const { $, S, num, norm, now, persist, render, quote } = deps;
 const publicProviders=createPublicMarketProviders({now});
 const lbankFetch=window.marketDesktop&&typeof window.marketDesktop.fetchLbank==="function"
  ?window.marketDesktop.fetchLbank.bind(window.marketDesktop)
  :fetch.bind(window);
 function effectiveRefreshMs(){const seconds=num(S.settings.interval);return (Number.isInteger(seconds)&&seconds>=1&&seconds<=3600?seconds:5)*1000}
 function scheduleRefresh(){if(S.timer)clearTimeout(S.timer);S.timer=setTimeout(refresh,effectiveRefreshMs())}
 function payload(x){if(Array.isArray(x))return x;for(const k of ["items","data","ticks","results"])if(Array.isArray(x?.[k]))return x[k];if(x?.symbol)return [x];return x&&typeof x==="object"?Object.values(x).filter(y=>y&&typeof y==="object"&&y.symbol):[]}
 function biquoteRows(x){if(Array.isArray(x))return x;for(const k of ["items","ticks","results"])if(Array.isArray(x[k]))return x[k];if(Array.isArray(x?.data))return x.data;const source=x?.data&&typeof x.data==="object"?x.data:x;if(source&&typeof source==="object"){if(source.symbol)return [source];return Object.entries(source).filter(([,v])=>v&&typeof v==="object").map(([key,value])=>({...value,symbol:value.symbol||value.name||key}))}return []}
 async function lbankRequest(path,body){return window.LBankFeed.request(path,body,{fetchImpl:lbankFetch})}
 async function getLbank(){return (await window.LBankFeed.fetchAll({fetchImpl:lbankFetch})).map(item=>({...item,source:"LBank Perpetual",receivedAt:now()}))}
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
   const error=Error("CoinMarketCap HTTP "+response.status+"؛ ممکن است این endpoint به پراکسی سمت سرور نیاز داشته باشد.");
   if(response.status===429){
    const retryAfter=response.headers?.get?.("Retry-After")||"";
    const seconds=Number(retryAfter),retryDate=Date.parse(retryAfter);
    error.retryAfterMs=Number.isFinite(seconds)&&seconds>0?seconds*1000:
     (Number.isFinite(retryDate)?Math.max(0,retryDate-Date.now()):60000);
   }
   throw error;
  }
  const data=await response.json();
  if(data?.status?.error_code&&Number(data.status.error_code)!==0)throw Error("CoinMarketCap API: "+String(data.status.error_message||data.status.error_code));
  const assets=Array.isArray(data.data)?data.data:[];if(!assets.length)throw Error("CoinMarketCap داده‌ای برنگرداند");
  const counts=new Map();assets.forEach(a=>{const s=String(a.symbol||"").trim().toUpperCase();if(s)counts.set(s,(counts.get(s)||0)+1)});
  return assets.filter(a=>{const s=String(a.symbol||"").trim().toUpperCase();return s&&counts.get(s)===1}).map(asset=>{
   const symbol=String(asset.symbol).trim().toUpperCase(),usd=asset.quote?.USD||{},price=Number(usd.price);
   if(!Number.isFinite(price)||price<=0)return null;
   const stamp=usd.last_updated||asset.last_updated||now(),parsed=Date.parse(stamp);
   return {symbol,description:asset.name||symbol,source:"CoinMarketCap",price,priceText:String(usd.price),priceKind:"USD Spot Reference",currency:"USD",change1hPct:Number.isFinite(Number(usd.percent_change_1h))?Number(usd.percent_change_1h):null,change24hPct:Number.isFinite(Number(usd.percent_change_24h))?Number(usd.percent_change_24h):null,updatedAt:Number.isFinite(parsed)?new Date(parsed).toISOString():now(),receivedAt:now(),status:"Live",cmcId:asset.id};
  }).filter(Boolean);
 }
 let cmcCache={data:null,expiresAt:0,promise:null,nextAllowedAt:0,failures:0,lastError:""};
 async function getCoinMarketCapCached({force=false}={}){
  const time=Date.now();
  if(!force&&cmcCache.data&&time<cmcCache.expiresAt)return cmcCache.data;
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
 const sourceTasks=[
  ["lbankQuotes", "LBank", getLbank, "lbank"],
  ["biquoteQuotes", "BiQuote", getBiQuote, "biquote"],
  ["coinMarketCapQuotes", "CoinMarketCap", getCoinMarketCapCached, "cmc"],
  ["binanceQuotes", "Binance", publicProviders.getBinance, "binance"],
  ["bybitQuotes", "Bybit", publicProviders.getBybit, "bybit"],
  ["okxQuotes", "OKX", publicProviders.getOKX, "okx"],
  ["krakenQuotes", "Kraken", publicProviders.getKraken, "kraken"],
  ["coinbaseQuotes", "Coinbase", publicProviders.getCoinbase, "coinbase"],
  ["coinGeckoQuotes", "CoinGecko", publicProviders.getCoinGecko, "coingecko"],
  ["coinPaprikaQuotes", "CoinPaprika", publicProviders.getCoinPaprika, "coinpaprika"],
  ["cryptoCompareQuotes", "CryptoCompare", publicProviders.getCryptoCompare, "cryptocompare"]
 ];
 async function refresh(){
  if(S.busy)return;S.busy=true;
  try{
   const results=await Promise.allSettled(sourceTasks.map(([, ,get,id])=>S.settings.providerEnabled?.[id]===false?Promise.resolve(null):get()));
   results.forEach((result,index)=>{
    const [property,name]=sourceTasks[index];
    if(result.status==="fulfilled"&&Array.isArray(result.value))S[property]=result.value;
    else if(result.status==="rejected")console.error(name+" refresh failed:",result.reason);
   });
   if(results[0].status==="fulfilled"){S.lbankSymbols=S.lbankQuotes.map(q=>q.symbol);S.lbankLastSuccessAt=Date.now();S.lbankFailures=0;S.lbankError=""}
   else{S.lbankFailures=(S.lbankFailures||0)+1;S.lbankError=results[0].reason?.message||"دریافت قیمت از LBank ناموفق بود"}
   S.quotes=sourceTasks.filter(([, , ,id])=>S.settings.providerEnabled?.[id]!==false).flatMap(([property])=>S[property]||[]).sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
   S.trades.filter(t=>t.status==="باز").forEach(t=>{const q=quote(t.symbol);if(q){t.currentPrice=q.price;t.priceUpdatedAt=q.updatedAt;t.priceSource=q.source+" / "+(q.priceKind||"Price")}});
   persist();render();
   $("status").textContent=sourceTasks.map(([property,name],i)=>name+" "+(S.settings.providerEnabled?.[sourceTasks[i][3]]===false?"خاموش":results[i].status==="fulfilled"?"✓ ("+(S[property]||[]).length+")":"✕")).join(" · ");
  }catch(error){console.error("Price refresh failed:",error);$("status").textContent="به‌روزرسانی قیمت‌ها با خطا مواجه شد: "+(error.message||error)}
  finally{S.busy=false;scheduleRefresh()}
 }
 return {
  lbankRequest,getLbank,getBiQuote,getCoinMarketCap,getCoinMarketCapCached,
  getBinance:publicProviders.getBinance,getBybit:publicProviders.getBybit,
  getOKX:publicProviders.getOKX,getKraken:publicProviders.getKraken,
  getCoinbase:publicProviders.getCoinbase,getCoinGecko:publicProviders.getCoinGecko,
  getCoinPaprika:publicProviders.getCoinPaprika,getCryptoCompare:publicProviders.getCryptoCompare,
  refresh,scheduleRefresh,effectiveRefreshMs,sourceTasks
 };
}
