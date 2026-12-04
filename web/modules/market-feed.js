export function createMarketFeed(deps) {
 const { $, S, num, norm, now, persist, render, quote } = deps;
 function effectiveRefreshMs(){const seconds=num(S.settings.interval);return (Number.isInteger(seconds)&&seconds>=1&&seconds<=3600?seconds:5)*1000}
 function scheduleRefresh(){if(S.timer)clearTimeout(S.timer);S.timer=setTimeout(refresh,effectiveRefreshMs())}
 function payload(x){if(Array.isArray(x))return x;for(const k of ["items","data","ticks","results"])if(Array.isArray(x?.[k]))return x[k];if(x?.symbol)return [x];return x&&typeof x==="object"?Object.values(x).filter(y=>y&&typeof y==="object"&&y.symbol):[]}
 function biquoteRows(x){if(Array.isArray(x))return x;for(const k of ["items","ticks","results"])if(Array.isArray(x?.[k]))return x[k];if(Array.isArray(x?.data))return x.data;const source=x?.data&&typeof x.data==="object"?x.data:x;if(source&&typeof source==="object"){if(source.symbol)return [source];return Object.entries(source).filter(([,v])=>v&&typeof v==="object").map(([key,value])=>({...value,symbol:value.symbol||value.name||key}))}return []}
 function lbankList(response){
  const data=response&&response.data;
  if(Array.isArray(data))return data;
  if(Array.isArray(data?.list))return data.list;
  if(Array.isArray(response?.list))return response.list;
  return [];
 }
 async function lbankRequest(path,body){
  return window.LBankFeed.request(path,body,{fetchImpl:fetch.bind(window)});
 }
 async function getLbank(){
  const quotes=await window.LBankFeed.fetchAll({fetchImpl:fetch.bind(window)});
  S.lbankSymbols=quotes.map(item=>item.symbol);
  S.lbankLastSuccessAt=Date.now();
  S.lbankFailures=0;
  S.lbankError="";
  return quotes;
 }
 async function getBiQuote(){
  const activeResponse=await fetch("https://biquote.io/api/active",{headers:{"Accept":"application/json"}});
  if(!activeResponse.ok)throw Error("BiQuote active HTTP "+activeResponse.status);
  const active=await activeResponse.json();
  const symbols=(Array.isArray(active)?active:payload(active)).map(x=>String(x.name||x.symbol||"").trim()).filter(Boolean);
  const unique=[...new Set(symbols)];
  if(!unique.length)throw Error("فهرست نمادهای فعال BiQuote خالی است");
  const metadata=new Map((Array.isArray(active)?active:payload(active)).map(x=>[String(x.name||x.symbol||"").toUpperCase(),x]));
  const batches=[];
  for(let i=0;i<unique.length;i+=80) batches.push(unique.slice(i,i+80));
  const responses=await Promise.all(batches.map(async batch=>{
   const params=new URLSearchParams();
   batch.forEach(symbol=>params.append("symbols",symbol));
   const response=await fetch("https://biquote.io/api/latest?"+params.toString(),{headers:{"Accept":"application/json"}});
   if(!response.ok)throw Error("BiQuote latest HTTP "+response.status);
   return biquoteRows(await response.json());
  }));
  return responses.flat().map(tick=>{
   const symbol=String(tick.symbol||tick.name||"").trim();
   const meta=metadata.get(symbol.toUpperCase())||{};
   const bid=num(tick.bid),ask=num(tick.ask),mid=num(tick.mid),rawMid=tick.mid,rawLast=tick.lastPrice??tick.last;
   const price=mid||(bid>0&&ask>0?(bid+ask)/2:num(rawLast)),priceText=mid?String(rawMid):String(bid>0&&ask>0?price:rawLast??price);
   if(!symbol||price<=0)return null;
   const stamp=tick.timestamp||tick.lastQuoteAt||now();
   const parsed=Date.parse(stamp);
   const updatedAt=Number.isFinite(parsed)?new Date(parsed).toISOString():now();
   const marketState=String(tick.marketState||"open").toLowerCase();
   return {symbol,description:tick.description||meta.description||symbol,source:"BiQuote",feedSource:tick.source||meta.source||"MT5",price,priceText,priceKind:mid?"Mid Price":(bid>0&&ask>0?"Bid/Ask Mid":"Last Price"),currency:symbol.endsWith("USD")?"USD":"—",updatedAt,status:marketState==="closed"?"Closed":tick.stale?"Stale":"Live"};
  }).filter(Boolean);
 }
 async function refresh(){
  if(S.busy)return;
  S.busy=true;
  try{
   const [lbankResult,biquoteResult]=await Promise.allSettled([getLbank(),getBiQuote()]);
   const cache=new Map(S.quotes.map(q=>[q.source+"|"+norm(q.symbol),q]));
   if(lbankResult.status==="fulfilled"){
    lbankResult.value.forEach(q=>cache.set(q.source+"|"+norm(q.symbol),q));
   }else{
    S.lbankFailures++;
    S.lbankError=lbankResult.reason?.message||"دریافت قیمت از LBank ناموفق بود";
    console.error("LBank price refresh failed:",lbankResult.reason);
   }
   if(biquoteResult.status==="fulfilled"){
    biquoteResult.value.forEach(q=>{
     if(!q||!q.symbol||!(num(q.price)>0))return;
     const key=q.source+"|"+norm(q.symbol);
     cache.set(key,{...cache.get(key),...q,receivedAt:now()});
    });
   }else{
    console.error("BiQuote price refresh failed:",biquoteResult.reason);
   }
   S.quotes=[...cache.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
   S.trades.filter(t=>t.status==="باز").forEach(t=>{
    const q=quote(t.symbol);
    if(q){t.currentPrice=q.price;t.priceUpdatedAt=q.updatedAt;t.priceSource=q.source+" / "+q.priceKind}
   });
   persist();
   render();
   const lbankText=lbankResult.status==="fulfilled"
    ?"LBank ✓ ("+lbankResult.value.length+" نماد)"
    :"LBank ✕ ("+S.lbankError+")";
   const biquoteText=biquoteResult.status==="fulfilled"
    ?"BiQuote ✓ ("+biquoteResult.value.length+" نماد)"
    :"BiQuote ✕";
   $("status").textContent=lbankText+" · "+biquoteText;
  }catch(error){
   console.error("Price refresh failed:",error);
   $("status").textContent="به‌روزرسانی قیمت‌ها با خطا مواجه شد: "+(error.message||error);
  }finally{
   S.busy=false;
   scheduleRefresh();
  }
 }
 return { lbankRequest, getLbank, getBiQuote, refresh, scheduleRefresh, effectiveRefreshMs };
}
