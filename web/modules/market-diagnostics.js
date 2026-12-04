export function createMarketDiagnostics(deps) {
 const { $, S, renderQuotes, persist, esc, getLbank, getBiQuote, getCoinMarketCap } = deps;
 async function runMarketDiagnostics(){
  const button=$("runMarketDiagnostics"),host=$("marketDiagnostics");if(button.disabled)return;
  button.disabled=true;button.textContent="در حال آزمایش مستقل سه منبع…";
  host.textContent="سه درخواست مستقل برای دریافت فهرست و قیمت دارایی‌ها در حال اجراست.";
  const results=[];
  try{
   const [lbank,biquote,cmc]=await Promise.allSettled([getLbank(),getBiQuote(),getCoinMarketCap()]);
   if(lbank.status==="fulfilled"){S.lbankQuotes=lbank.value;S.lbankSymbols=S.lbankQuotes.map(x=>x.symbol);S.lbankLastSuccessAt=Date.now();S.lbankFailures=0;S.lbankError=""}
   else{S.lbankFailures=(S.lbankFailures||0)+1;S.lbankError=lbank.reason?.message||"خطای نامشخص"}
   if(biquote.status==="fulfilled")S.biquoteQuotes=biquote.value;
   if(cmc.status==="fulfilled")S.coinMarketCapQuotes=cmc.value;
   S.quotes=[...(S.lbankQuotes||[]),...(S.biquoteQuotes||[]),...(S.coinMarketCapQuotes||[])];
   const entries=[
    ["BiQuote",biquote,S.biquoteQuotes||[]],
    ["LBank",lbank,S.lbankQuotes||[]],
    ["CoinMarketCap",cmc,S.coinMarketCapQuotes||[]]
   ];
   entries.forEach(([name,result,rows])=>results.push({name,ok:result.status==="fulfilled",detail:result.status==="fulfilled"?"دریافت مستقل موفق؛ "+rows.length+" دارایی با قیمت معتبر":(result.reason?.message||"درخواست ناموفق بود")}));
   persist();renderQuotes();
  }catch(error){results.push({name:"خطای اجرای عیب‌یابی",ok:false,detail:error.message||String(error)})}
  finally{
   host.innerHTML=results.map((r,i)=>"<div style='padding:8px 0;border-bottom:1px solid var(--line)'><b style='color:"+(r.ok?"var(--g)":"var(--r)")+"'>"+(r.ok?"✓ ":"✕ ")+(i+1)+". "+esc(r.name)+"</b><div style='overflow-wrap:anywhere'>"+esc(r.detail)+"</div></div>").join("")||"تستی اجرا نشد.";
   button.disabled=false;button.textContent="اجرای دوباره تست مستقل سه منبع";
  }
 }
 return {runMarketDiagnostics};
}
