export function createMarketDiagnostics(deps) {
 const { $, S, renderQuotes, persist, esc } = deps;
 const sources=[
  ["lbankQuotes","LBank",deps.getLbank,"lbank"],
  ["biquoteQuotes","BiQuote",deps.getBiQuote,"biquote"],
  ["coinMarketCapQuotes","CoinMarketCap",deps.getCoinMarketCap,"cmc"],
  ["binanceQuotes","Binance",deps.getBinance,"binance"],
  ["bybitQuotes","Bybit",deps.getBybit,"bybit"],
  ["okxQuotes","OKX",deps.getOKX,"okx"],
  ["krakenQuotes","Kraken",deps.getKraken,"kraken"],
  ["coinbaseQuotes","Coinbase",deps.getCoinbase,"coinbase"],
  ["coinGeckoQuotes","CoinGecko",deps.getCoinGecko,"coingecko"],
  ["coinPaprikaQuotes","CoinPaprika",deps.getCoinPaprika,"coinpaprika"],
  ["cryptoCompareQuotes","CryptoCompare",deps.getCryptoCompare,"cryptocompare"]
 ];
 async function testMarketSource(id){
  const source=sources.find(([, , ,sourceId])=>sourceId===id);
  const host=$("marketDiagnostics");
  if(!source||!source[2])return;
  const [property,name,get]=source;
  host.textContent="در حال آزمایش اتصال "+name+"…";
  try{
   const data=await get({force:true});
   if(!Array.isArray(data)||!data.length)throw new Error("هیچ قیمت معتبری دریافت نشد.");
   S[property]=data;
   S.quotes=sources.filter(([, , ,id])=>S.settings.providerEnabled?.[id]!==false).flatMap(([key])=>S[key]||[]).sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
   persist();renderQuotes();
   host.innerHTML="<b style='color:var(--g)'>✓ "+esc(name)+" متصل است</b><div>"+data.length+" قیمت معتبر دریافت شد.</div>";
  }catch(error){
   host.innerHTML="<b style='color:var(--r)'>✕ اتصال "+esc(name)+" ناموفق بود</b><div style='overflow-wrap:anywhere'>"+esc(error?.message||String(error))+"</div>";
  }
 }
 async function runMarketDiagnostics(){
  const button=$("runMarketDiagnostics"),host=$("marketDiagnostics");if(button.disabled)return;
  button.disabled=true;button.textContent="در حال آزمایش ۱۱ منبع…";
  host.textContent="برای هر منبع یک درخواست مستقل اجرا می‌شود؛ پاسخ HTTP و وجود قیمت معتبر بررسی خواهد شد.";
  const results=await Promise.allSettled(sources.map(([, ,get])=>get({force:true})));
  results.forEach((result,index)=>{
   const [property]=sources[index];
   if(result.status==="fulfilled")S[property]=result.value;
  });
  S.quotes=sources.filter(([, , ,id])=>S.settings.providerEnabled?.[id]!==false).flatMap(([property])=>S[property]||[]).sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
  const lbank=results[0];
  if(lbank.status==="fulfilled"){S.lbankSymbols=S.lbankQuotes.map(x=>x.symbol);S.lbankLastSuccessAt=Date.now();S.lbankFailures=0;S.lbankError=""}
  else{S.lbankFailures=(S.lbankFailures||0)+1;S.lbankError=lbank.reason?.message||"خطای نامشخص"}
  persist();renderQuotes();
  host.innerHTML=results.map((result,index)=>{
   const [property,name]=sources[index],rows=S[property]||[];
   const ok=result.status==="fulfilled",detail=ok
    ?"دریافت و اعتبارسنجی موفق؛ "+rows.length+" قیمت معتبر"
    :(result.reason?.message||"درخواست ناموفق بود");
   return "<div style='padding:8px 0;border-bottom:1px solid var(--line)'><b style='color:"+(ok?"var(--g)":"var(--r)")+"'>"+(ok?"✓ ":"✕ ")+(index+1)+". "+esc(name)+"</b><div style='overflow-wrap:anywhere'>"+esc(detail)+"</div></div>";
  }).join("")||"تستی اجرا نشد.";
  button.disabled=false;button.textContent="اجرای دوباره تست اتصال همه ۱۱ منبع";
 }
 return {runMarketDiagnostics,testMarketSource};
}
