export function createMarketDiagnostics(deps) {
 const { $, S, renderQuotes, persist, esc } = deps;
 const sources=[
  ["lbankQuotes","LBank",deps.getLbank],
  ["biquoteQuotes","BiQuote",deps.getBiQuote],
  ["coinMarketCapQuotes","CoinMarketCap",deps.getCoinMarketCap],
  ["binanceQuotes","Binance",deps.getBinance],
  ["bybitQuotes","Bybit",deps.getBybit],
  ["okxQuotes","OKX",deps.getOKX],
  ["krakenQuotes","Kraken",deps.getKraken],
  ["coinbaseQuotes","Coinbase",deps.getCoinbase],
  ["coinGeckoQuotes","CoinGecko",deps.getCoinGecko],
  ["coinPaprikaQuotes","CoinPaprika",deps.getCoinPaprika],
  ["cryptoCompareQuotes","CryptoCompare",deps.getCryptoCompare]
 ];
 async function runMarketDiagnostics(){
  const button=$("runMarketDiagnostics"),host=$("marketDiagnostics");if(button.disabled)return;
  button.disabled=true;button.textContent="در حال آزمایش ۱۱ منبع…";
  host.textContent="برای هر منبع یک درخواست مستقل اجرا می‌شود؛ پاسخ HTTP و وجود قیمت معتبر بررسی خواهد شد.";
  const results=await Promise.allSettled(sources.map(([, ,get])=>get({force:true})));
  results.forEach((result,index)=>{
   const [property]=sources[index];
   if(result.status==="fulfilled")S[property]=result.value;
  });
  S.quotes=sources.flatMap(([property])=>S[property]||[]).sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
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
 return {runMarketDiagnostics};
}
