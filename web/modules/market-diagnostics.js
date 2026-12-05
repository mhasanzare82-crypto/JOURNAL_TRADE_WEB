export function createMarketDiagnostics(deps) {
 const { $, S, norm, renderQuotes, persist, esc } = deps;
 const sources=[["Bybit",deps.getBybit],["LBank",deps.getLbank],["BiQuote",deps.getBiQuote]];
 async function runMarketDiagnostics(){
  const button=$("runMarketDiagnostics"),host=$("marketDiagnostics");
  if(button.disabled)return;
  button.disabled=true;button.textContent="در حال آزمایش اتصال Bybit و LBank و BiQuote…";
  host.textContent="برای هر منبع یک درخواست مستقل اجرا می‌شود؛ پاسخ API و وجود قیمت معتبر بررسی خواهد شد.";
  const results=await Promise.allSettled(sources.map(([,get])=>get({force:true})));
  const cache=new Map(S.quotes.filter(q=>q&&!(results[0].status==="fulfilled"&&q.source==="Bybit")&&!(results[1].status==="fulfilled"&&(q.source==="LBank Perpetual"||q.source==="LBank"))&&!(results[2].status==="fulfilled"&&q.source==="BiQuote")).map(q=>[q.source+"|"+norm(q.symbol),q]));
  results.forEach(result=>{if(result.status==="fulfilled"&&Array.isArray(result.value))result.value.forEach(q=>cache.set(q.source+"|"+norm(q.symbol),q))});
  S.quotes=[...cache.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
  persist();renderQuotes();
  host.innerHTML=results.map((result,index)=>{
   const [name]=sources[index],ok=result.status==="fulfilled",rows=ok?result.value:[];
   const detail=ok?"دریافت و اعتبارسنجی موفق؛ "+rows.length+" قیمت معتبر":(result.reason?.message||"درخواست ناموفق بود");
   return "<div style='padding:8px 0;border-bottom:1px solid var(--line)'><b style='color:"+(ok?"var(--g)":"var(--r)")+"'>"+(ok?"✓ ":"✕ ")+(index+1)+". "+esc(name)+"</b><div style='overflow-wrap:anywhere'>"+esc(detail)+"</div></div>";
  }).join("")||"تستی اجرا نشد.";
  button.disabled=false;button.textContent="اجرای دوباره تست اتصال منابع قیمت";
 }
 return {runMarketDiagnostics};
}
