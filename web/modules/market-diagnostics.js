export function createMarketDiagnostics(deps) {
 const { $, S, norm, renderQuotes, persist, esc } = deps;
async function runMarketDiagnostics(){
 const button=$("runMarketDiagnostics"),host=$("marketDiagnostics");
 if(button.disabled)return;
 button.disabled=true;button.textContent="در حال آزمایش دریافت همه قیمت‌ها از LBank…";
 host.textContent="در حال ارسال یک درخواست مستقیم برای تمام تیکرهای بازار USDT Perpetual.";
 const results=[];
 const stages=[
  "بارگذاری سرویس مستقیم LBank",
  "ارسال دقیقاً یک درخواست برای تمام قراردادهای خطی",
  "دریافت پاسخ کامل بازار از LBank",
  "اعتبارسنجی قیمت واقعی GOLDUSDT",
  "اعتبارسنجی قیمت چند قرارداد USDT Perpetual",
  "ثبت قیمت‌ها در وضعیت برنامه",
  "نمایش قیمت‌های دریافتی در جدول"
 ];
 let stageIndex=0;
 const pass=detail=>{results.push({name:stages[stageIndex],ok:true,detail});stageIndex++};
 const fail=detail=>{results.push({name:stages[stageIndex],ok:false,detail});stageIndex++};
 const requireStage=(condition,detail)=>{if(!condition){fail(detail);throw new Error(detail)}pass(detail)};
 try{
  requireStage(!!window.LBankFeed&&typeof window.LBankFeed.fetchAll==="function"&&
   typeof window.LBankFeed.resetDiagnostics==="function",
   "ماژول دریافت مستقیم قیمت LBank بارگذاری شده است.");
  window.LBankFeed.resetDiagnostics();
  const quotes=await window.LBankFeed.fetchAll({fetchImpl:fetch.bind(window)});
  const diagnostics=window.LBankFeed.getDiagnostics();
  requireStage(diagnostics.requestsSent===1&&diagnostics.endpoint==="/api/v3/market/tickers-full"&&
   diagnostics.category==="linear",
   "یک درخواست POST به "+diagnostics.endpoint+" با category=linear ارسال شد.");
  requireStage(diagnostics.responseTickerCount>2&&quotes.length>2,
   "تیکرهای پاسخ LBank: "+diagnostics.responseTickerCount+"؛ قیمت‌های معتبر USDT: "+quotes.length);
  const gold=quotes.find(item=>item.symbol==="GOLDUSDT");
  requireStage(!!gold&&Number(gold.price)>0,
   gold?"قیمت واقعی GOLDUSDT از LBank: "+gold.price:
   "GOLDUSDT در پاسخ یافت نشد؛ نمونه نمادها: "+quotes.slice(0,15).map(item=>item.symbol).join("، "));
  requireStage(quotes.filter(item=>item.symbol!=="GOLDUSDT").length>1,
   "چند نماد دیگر نیز قیمت معتبر دریافت کردند: "+quotes.slice(0,12).map(item=>item.symbol).join("، "));
  const cache=new Map(S.quotes.map(item=>[item.source+"|"+norm(item.symbol),item]));
  quotes.forEach(item=>cache.set("LBank Perpetual|"+norm(item.symbol),item));
  S.lbankSymbols=quotes.map(item=>item.symbol);
  S.lbankLastSuccessAt=Date.now();
  S.lbankFailures=0;
  S.lbankError="";
  S.quotes=[...cache.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.source.localeCompare(b.source));
  requireStage(S.quotes.filter(item=>item.source==="LBank Perpetual"&&Number(item.price)>0).length===quotes.length,
   "تعداد قیمت‌های LBank ثبت‌شده در برنامه: "+quotes.length);
  const oldSearch=$("search").value,oldCategory=$("marketCategoryFilter").value;
  $("search").value="";$("marketCategoryFilter").value="all";
  renderQuotes();
  const rows=Array.from($("quotes").querySelectorAll("tr")).filter(item=>
   item.cells.length>=5&&item.cells[3].textContent.trim()==="LBank Perpetual"&&
   item.cells[4].textContent.trim()!==""&&item.cells[4].textContent.trim()!=="—");
  $("search").value=oldSearch;$("marketCategoryFilter").value=oldCategory;
  renderQuotes();
  requireStage(rows.length>1,
   "ردیف‌های دارای قیمت واقعی LBank در جدول: "+rows.length);
  try{persist()}catch(storageError){throw new Error("ذخیره وضعیت برنامه ناموفق بود: "+(storageError.message||storageError))}
 }catch(error){
  if(stageIndex<stages.length&&(!results.length||results[results.length-1].ok))fail(error.message||String(error));
  while(stageIndex<stages.length)results.push({name:stages[stageIndex++],ok:null,detail:"به‌دلیل شکست مرحله قبلی اجرا نشد."});
 }finally{
  const passed=results.filter(item=>item.ok===true).length;
  const failed=results.filter(item=>item.ok===false).length;
  host.innerHTML="<div style='padding:8px 0;font-weight:bold;color:"+(failed?"var(--r)":"var(--g)")+"'>نتیجه تست درخواست یک‌جای LBank: "+passed.toLocaleString("en-US")+"/"+stages.length.toLocaleString("en-US")+" مرحله موفق"+(failed?"؛ اولین خطا در مرحله "+(results.findIndex(item=>item.ok===false)+1):"")+"</div>"+
   results.map((item,index)=>"<div style='padding:7px 0;border-bottom:1px solid var(--line)'><b style='color:"+(item.ok===true?"var(--g)":item.ok===false?"var(--r)":"var(--m)")+"'>"+(item.ok===true?"✓ ":item.ok===false?"✕ ":"– ")+(index+1)+". "+esc(item.name)+"</b><div style='overflow-wrap:anywhere'>"+esc(item.detail)+"</div></div>").join("");
  button.disabled=false;button.textContent="اجرای دوباره تست همه نمادهای LBank";
 }
}
 return { runMarketDiagnostics };
}
