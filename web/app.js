"use strict";
const KEY="journalTrade.web.v1",S={trades:[],quotes:[],settings:{precision:2,interval:null,marketCategories:{groups:[],assignments:{}}},goals:{dailyTarget:100,dailyTargetPct:0,dailyActual:0,dailyActualPct:0,weeklyTarget:500,weeklyTargetPct:0,weeklyActual:0,weeklyActualPct:0,monthlyTarget:2000,monthlyTargetPct:0,monthlyActual:0,monthlyActualPct:0},selected:null,timer:null,busy:false,lbankSymbols:[],lbankMeta:new Map(),lbankError:"",lbankLastSuccessAt:0,lbankFailures:0};
const $=id=>document.getElementById(id),num=v=>{const x=Number(String(v??"").replace(/,/g,""));return Number.isFinite(x)?x:0},fmt=(v,d=4)=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{maximumFractionDigits:d}):"—",fmtValue=(v,d=S.settings.precision)=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{maximumFractionDigits:Math.max(0,Math.min(10,Number(d)||0))}):"—",fmtAssetValue=(v,symbol)=>{const q=quote(symbol),shape=priceShape(v,q&&q.priceText),rules=S.settings.precisionRules||{},raw=shape&&rules[shape.key],digits=Number(raw);return Number.isInteger(digits)&&digits>=0&&digits<=10&&Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}):fmtValue(v)},esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),norm=s=>String(s||"").toUpperCase().replace(/\.P$/,"").replace(/[\s/_-]/g,"").replace(/[^A-Z0-9]/g,""),now=()=>new Date().toISOString(),dir=s=>s==="فروش"?-1:1;
function persist(){localStorage.setItem(KEY,JSON.stringify({version:1,trades:S.trades,quotes:S.quotes,settings:S.settings,goals:S.goals,updatedAt:now()}))}
function load(){try{const x=JSON.parse(localStorage.getItem(KEY)||"{}");if(Array.isArray(x.trades))S.trades=x.trades;if(Array.isArray(x.quotes))S.quotes=x.quotes.filter(q=>q&&q.symbol&&num(q.price)>0);S.settings=Object.assign(S.settings,x.settings||{});S.settings.precision=Math.max(0,Math.min(10,Number.isInteger(Number(S.settings.precision))?Number(S.settings.precision):2));if(!S.settings.precisionRules||typeof S.settings.precisionRules!=="object"||Array.isArray(S.settings.precisionRules))S.settings.precisionRules={};Object.keys(S.settings.precisionRules).forEach(key=>{const value=Number(S.settings.precisionRules[key]);if(!Number.isInteger(value)||value<0||value>10)delete S.settings.precisionRules[key];else S.settings.precisionRules[key]=value});if(S.settings.interval===5)S.settings.interval=null;ensureMarketCategoryState();S.goals=Object.assign(S.goals,x.goals||{})}catch(e){console.warn(e)}}
function priceShape(value,sourceText){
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
function marketPriceGroups(){
 const symbols=[...new Set(S.quotes.filter(q=>q&&q.symbol&&num(q.price)>0).map(q=>norm(q.symbol)))],groups=new Map();
 symbols.forEach(symbol=>{
  const q=quote(symbol)||S.quotes.find(item=>norm(item.symbol)===symbol&&num(item.price)>0);
  if(!q)return;const shape=priceShape(q.price,q.priceText);if(!shape)return;
  if(!groups.has(shape.key))groups.set(shape.key,{...shape,assets:[]});
  groups.get(shape.key).assets.push({symbol:q.symbol,price:q.price,priceText:q.priceText||String(q.price)});
 });
 return [...groups.values()].sort((a,b)=>a.integerDigits-b.integerDigits||a.fractionDigits-b.fractionDigits);
}
function renderPrecisionSamples(){
 const host=$("precisionSamples");if(!host)return;
 const groups=marketPriceGroups(),rules=S.settings.precisionRules||(S.settings.precisionRules={});
 if(!groups.length){host.innerHTML="<div class='empty'>هنوز قیمت معتبری از بازار دریافت نشده است؛ پس از دریافت قیمت‌ها، تمام گروه‌های واقعی اینجا نمایش داده می‌شوند.</div>";return}
 const options=Array.from({length:11},(_,i)=>"<option value='"+i+"'>"+i.toLocaleString("fa-IR")+" رقم اعشار</option>").join("");
 host.innerHTML=groups.map(group=>{
  const sample=group.assets[0],digits=Number.isInteger(Number(rules[group.key]))?Number(rules[group.key]):S.settings.precision,preview=Number(sample.price).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}),assets=group.assets.map(x=>esc(x.symbol)).join("، ");
  return "<article class='precision-sample' data-precision-group='"+group.key+"'><div class='precision-sample-head'><b>"+group.integerDigits.toLocaleString("fa-IR")+" رقم قبل ممیز · "+group.fractionDigits.toLocaleString("fa-IR")+" رقم بعد ممیز</b><span class='pill'>"+group.assets.length.toLocaleString("fa-IR")+" دارایی</span></div><div class='precision-sample-values'><div><small class='muted'>نمونه قیمت واقعی · "+esc(sample.symbol)+"</small><strong class='num'>"+esc(sample.priceText)+"</strong></div><div><small class='muted'>نمایش با دقت انتخابی</small><strong class='num' data-precision-preview>"+esc(preview)+"</strong></div></div><div class='field'><label>تعداد رقم اعشار برای تمام دارایی‌های این گروه</label><select data-precision-key='"+group.key+"' aria-label='دقت اعشار گروه "+group.key+"'>"+options+"</select></div><div class='precision-assets'>نمادهای این گروه: "+assets+"</div></article>";
 }).join("");
 host.querySelectorAll("select[data-precision-key]").forEach(select=>{
  const key=select.dataset.precisionKey,current=Number.isInteger(Number(rules[key]))?Number(rules[key]):S.settings.precision;select.value=String(current);
  select.onchange=()=>{
   const value=Number(select.value);if(!Number.isInteger(value)||value<0||value>10)return;
   S.settings.precisionRules=S.settings.precisionRules||{};S.settings.precisionRules[key]=value;persist();
   const preview=select.closest(".precision-sample").querySelector("[data-precision-preview]"),sample=groups.find(group=>group.key===key).assets[0];
   if(preview)preview.textContent=Number(sample.price).toLocaleString("en-US",{minimumFractionDigits:value,maximumFractionDigits:value});
   render();
  };
 });
}
function quote(symbol){return S.quotes.filter(q=>norm(q.symbol)===norm(symbol)&&q.price>0).sort((a,b)=>(Number(fresh(b))-Number(fresh(a)))||((a.source==="LBank Perpetual"?0:1)-(b.source==="LBank Perpetual"?0:1)))[0]}
function fresh(q){return !!q&&Date.now()-new Date(q.updatedAt).getTime()<=30000}
function effectiveRefreshMs(){const seconds=num(S.settings.interval);return (Number.isInteger(seconds)&&seconds>=1&&seconds<=3600?seconds:5)*1000}
function scheduleRefresh(){if(S.timer)clearTimeout(S.timer);S.timer=setTimeout(refresh,effectiveRefreshMs())}
function gross(t,p){return (p-num(t.entryPrice))*num(t.quantity)*dir(t.side)}
function fees(t){return num(t.entryFee)+num(t.exitFee)+num(t.fundingFees)}
function openNet(t){return gross(t,num(t.currentPrice))-fees(t)}
function risk(t,p=num(t.entryPrice)){const x=num(t.stopLossPrice);if(!x||!p)return null;return (t.side==="فروش"?x>p:x<p)?Math.abs(x-p)*num(t.quantity):null}
function reward(t,p=num(t.entryPrice)){const x=num(t.takeProfitPrice);if(!x||!p)return null;return (t.side==="فروش"?x<p:x>p)?Math.abs(x-p)*num(t.quantity):null}
function ratio(t,p=num(t.entryPrice)){const a=risk(t,p),b=reward(t,p);return a>0&&b!==null?b/a:null}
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
  const oldSearch=$("search").value;
  $("search").value="";
  renderQuotes();
  const rows=Array.from($("quotes").querySelectorAll("tr")).filter(item=>
   item.cells.length>=4&&item.cells[2].textContent.trim()==="LBank Perpetual"&&
   item.cells[3].textContent.trim()!==""&&item.cells[3].textContent.trim()!=="—");
  $("search").value=oldSearch;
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
  host.innerHTML="<div style='padding:8px 0;font-weight:bold;color:"+(failed?"var(--r)":"var(--g)")+"'>نتیجه تست درخواست یک‌جای LBank: "+passed+"/"+stages.length+" مرحله موفق"+(failed?"؛ اولین خطا در مرحله "+(results.findIndex(item=>item.ok===false)+1):"")+"</div>"+
   results.map((item,index)=>"<div style='padding:7px 0;border-bottom:1px solid var(--line)'><b style='color:"+(item.ok===true?"var(--g)":item.ok===false?"var(--r)":"var(--m)")+"'>"+(item.ok===true?"✓ ":item.ok===false?"✕ ":"– ")+(index+1)+". "+esc(item.name)+"</b><div style='overflow-wrap:anywhere'>"+esc(item.detail)+"</div></div>").join("");
  button.disabled=false;button.textContent="اجرای دوباره تست همه نمادهای LBank";
 }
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
function ensureMarketCategoryState(){
 const current=S.settings.marketCategories&&typeof S.settings.marketCategories==="object"?S.settings.marketCategories:{};
 const groups=Array.isArray(current.groups)?current.groups:[];
 const validGroups=groups.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"&&item.name.trim()).map(item=>({id:item.id,name:item.name.trim(),color:/^#[0-9a-f]{6}$/i.test(item.color||"")?item.color:"#3985ff"}));
 const validIds=new Set(validGroups.map(item=>item.id)),assignments=current.assignments&&typeof current.assignments==="object"&&!Array.isArray(current.assignments)?current.assignments:{},cleanAssignments={};
 Object.entries(assignments).forEach(([symbol,id])=>{const key=norm(symbol);if(key&&validIds.has(id))cleanAssignments[key]=id});
 S.settings.marketCategories={groups:validGroups,assignments:cleanAssignments};
}
function marketCategoryState(){ensureMarketCategoryState();return S.settings.marketCategories}
function marketCategoryOptions(symbol){
 const selected=marketCategoryState().assignments[norm(symbol)]||"";
 return "<option value=''>بدون دسته‌بندی</option>"+marketCategoryState().groups.map(group=>"<option value='"+esc(group.id)+"'"+(group.id===selected?" selected":"")+">"+esc(group.name)+"</option>").join("");
}
function renderMarketCategoryManager(){
 const state=marketCategoryState(),search=String($("marketCategorySearch").value||"").trim().toLocaleLowerCase(),counts=new Map();
 Object.values(state.assignments).forEach(id=>{if(id)counts.set(id,(counts.get(id)||0)+1)});
 const groups=state.groups.filter(group=>!search||group.name.toLocaleLowerCase().includes(search));
 $("marketCategorySummary").textContent=state.groups.length.toLocaleString("fa-IR")+" دسته · "+Object.keys(state.assignments).length.toLocaleString("fa-IR")+" نماد دسته‌بندی‌شده";
 $("marketCategoryList").innerHTML=groups.map(group=>"<div class='market-category-chip' style='--category-color:"+esc(group.color)+"'><i class='category-dot'></i><span>"+esc(group.name)+"</span><span class='category-count'>"+(counts.get(group.id)||0).toLocaleString("fa-IR")+" نماد</span><button type='button' class='ghost' data-market-category-action='edit' data-market-category-id='"+esc(group.id)+"'>ویرایش</button><button type='button' class='bad' data-market-category-action='delete' data-market-category-id='"+esc(group.id)+"'>حذف</button></div>").join("")||"<div class='empty'>"+(state.groups.length?"دسته‌ای با این نام پیدا نشد.":"هنوز دسته‌ای ایجاد نشده است؛ از فرم بالا اولین دسته را بساز.")+"</div>";
 const filter=$("marketCategoryFilter"),previous=filter.value;
 filter.innerHTML="<option value='all'>همه نمادها</option><option value='uncategorized'>بدون دسته‌بندی</option>"+state.groups.map(group=>"<option value='"+esc(group.id)+"'>"+esc(group.name)+"</option>").join("");
 filter.value=[...filter.options].some(option=>option.value===previous)?previous:"all";
}
function renderQuotes(){
 const query=norm($("search").value),queryText=String($("search").value||"").trim().toLocaleLowerCase(),state=marketCategoryState(),filter=$("marketCategoryFilter").value;
 const rows=S.quotes.filter(item=>{
  const matchesSearch=!queryText||norm(item.symbol).includes(query)||norm(item.description).includes(query)||norm(item.source).includes(query)||String(item.description||"").toLocaleLowerCase().includes(queryText)||String(item.source||"").toLocaleLowerCase().includes(queryText);
  const categoryId=state.assignments[norm(item.symbol)]||"";
  const matchesCategory=filter==="all"||(filter==="uncategorized"?!categoryId:categoryId===filter);
  return matchesSearch&&matchesCategory;
 });
 $("quotes").innerHTML=rows.map(item=>"<tr><td><b>"+esc(item.symbol)+"</b></td><td><select class='market-symbol-category' aria-label='دسته‌بندی "+esc(item.symbol)+"' data-market-symbol='"+esc(item.symbol)+"'>"+marketCategoryOptions(item.symbol)+"</select></td><td>"+esc(item.description)+"</td><td>"+esc(item.source)+"</td><td class=num>"+fmtAssetValue(item.price,item.symbol)+"</td><td>"+esc(item.currency)+"</td><td><span class='pill "+(fresh(item)&&item.status==="Live"?"live":"stale")+"'>"+esc(item.status)+"</span></td><td class=small>"+quoteAge(item)+"</td></tr>").join("")||"<tr><td colspan=8 class=empty>موردی پیدا نشد</td></tr>";
 $("quotes").querySelectorAll("[data-market-symbol]").forEach(select=>select.onchange=()=>{
  const symbol=norm(select.dataset.marketSymbol),categoryId=select.value;
  if(categoryId)state.assignments[symbol]=categoryId;else delete state.assignments[symbol];
  persist();renderMarketCategoryManager();renderQuotes();
 });
 $("quoteCount").textContent="نمایش "+rows.length.toLocaleString("fa-IR")+" ردیف قیمت · "+new Set(rows.map(item=>norm(item.symbol))).size.toLocaleString("fa-IR")+" نماد یکتا";
}
function bindMarketCategories(){
 $("addMarketCategory").onclick=()=>{
  const name=$("newMarketCategoryName").value.trim(),state=marketCategoryState();
  if(!name){$("newMarketCategoryName").focus();return}
  if(state.groups.some(group=>group.name.toLocaleLowerCase()===name.toLocaleLowerCase())){alert("دسته‌ای با این نام از قبل وجود دارد.");return}
  state.groups.push({id:"market-category-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8),name,color:$("newMarketCategoryColor").value||"#3985ff"});
  $("newMarketCategoryName").value="";persist();renderMarketCategoryManager();renderQuotes();
 };
 $("newMarketCategoryName").addEventListener("keydown",event=>{if(event.key==="Enter")$("addMarketCategory").click()});
 $("marketCategorySearch").oninput=renderMarketCategoryManager;
 $("marketCategoryFilter").onchange=renderQuotes;
 $("marketCategoryList").onclick=event=>{
  const button=event.target.closest("[data-market-category-action]");if(!button)return;
  const state=marketCategoryState(),group=state.groups.find(item=>item.id===button.dataset.marketCategoryId);if(!group)return;
  if(button.dataset.marketCategoryAction==="edit"){
   const name=prompt("نام جدید دسته‌بندی را وارد کن:",group.name);if(name===null)return;
   const cleaned=name.trim();if(!cleaned){alert("نام دسته‌بندی نمی‌تواند خالی باشد.");return}
   if(state.groups.some(item=>item.id!==group.id&&item.name.toLocaleLowerCase()===cleaned.toLocaleLowerCase())){alert("دسته‌ای با این نام از قبل وجود دارد.");return}
   const color=prompt("کد رنگ دسته‌بندی را وارد کن (HEX):",group.color);if(color===null)return;
   const cleanedColor=color.trim();if(!/^#[0-9a-f]{6}$/i.test(cleanedColor)){alert("کد رنگ باید مانند #3985ff باشد.");return}
   group.name=cleaned;group.color=cleanedColor;
  }else if(button.dataset.marketCategoryAction==="delete"){
   if(!confirm("دسته «"+group.name+"» حذف شود؟ نمادهای آن به حالت بدون دسته‌بندی منتقل می‌شوند."))return;
   state.groups=state.groups.filter(item=>item.id!==group.id);
   Object.keys(state.assignments).forEach(symbol=>{if(state.assignments[symbol]===group.id)delete state.assignments[symbol]});
  }
  persist();renderMarketCategoryManager();renderQuotes();
 };
 renderMarketCategoryManager();
}
function quoteAge(q){const stamp=Date.parse(q.receivedAt||q.updatedAt||"");if(!Number.isFinite(stamp))return "نامشخص";const seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));return seconds===0?"همین الان":seconds.toLocaleString("fa-IR")+" ثانیه پیش"}
function closedTradesInRange(prefix){const from=$(prefix+"From").value,to=$(prefix+"To").value;if(from&&to&&from>to)return [];return S.trades.filter(t=>{if(t.status!=="بسته"||!t.closedAt)return false;const stamp=new Date(t.closedAt);if(!Number.isFinite(stamp.getTime()))return false;const day=stamp.toISOString().slice(0,10);return (!from||day>=from)&&(!to||day<=to)})}
function rangeMessage(prefix){const from=$(prefix+"From").value,to=$(prefix+"To").value;return from&&to&&from>to?"تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.":from||to?"نتایج فقط برای بازه انتخاب‌شده نمایش داده می‌شوند.":"تمام سوابق معاملاتی نمایش داده می‌شوند."}
function renderStats(){const o=S.trades.filter(t=>t.status==="باز"),allClosed=S.trades.filter(t=>t.status==="بسته"),f=o.reduce((a,t)=>a+openNet(t),0),allRealized=allClosed.reduce((a,t)=>a+num(t.netRealizedPnl),0),initial=Math.max(0,num(S.settings.accountInitialBalance)),c=closedTradesInRange("accountStats"),r=c.reduce((a,t)=>a+num(t.netRealizedPnl),0),wins=c.filter(t=>num(t.netRealizedPnl)>0),losses=c.filter(t=>num(t.netRealizedPnl)<0),grossProfit=wins.reduce((a,t)=>a+num(t.netRealizedPnl),0),grossLoss=Math.abs(losses.reduce((a,t)=>a+num(t.netRealizedPnl),0)),avgWin=wins.length?grossProfit/wins.length:null,avgLoss=losses.length?grossLoss/losses.length:null,winMarginPct=wins.filter(t=>num(t.margin)>0),lossMarginPct=losses.filter(t=>num(t.margin)>0),avgWinMarginPct=winMarginPct.length?winMarginPct.reduce((a,t)=>a+num(t.netRealizedPnl)/num(t.margin)*100,0)/winMarginPct.length:null,avgLossMarginPct=lossMarginPct.length?lossMarginPct.reduce((a,t)=>a+Math.abs(num(t.netRealizedPnl))/num(t.margin)*100,0)/lossMarginPct.length:null,rrValues=c.map(t=>ratio(t)).filter(v=>Number.isFinite(v)&&v>=0),avgRR=rrValues.length?rrValues.reduce((a,v)=>a+v,0)/rrValues.length:null,pct=v=>initial>0?fmt(v/initial*100,2)+"%":"—",setMetric=(id,value,sign)=>{$(id).textContent=value;$(id).className="metric "+(sign===undefined?"":sign>0?"pos":sign<0?"neg":"")};$("sOpen").textContent=o.length;$("sClosed").textContent=allClosed.length;$("sFloat").textContent=fmt(f);$("sReal").textContent=fmt(allRealized);$("sOpenPnl").textContent=fmt(f)+" $";$("sClosedPnl").textContent=fmt(allRealized)+" $";$("sTotalPnl").textContent=fmt(allRealized+f)+" $";$("sFloat").className="metric "+(f>=0?"pos":"neg");$("sReal").className="metric "+(allRealized>=0?"pos":"neg");$("sOpenPnl").className="metric "+(f>=0?"pos":"neg");$("sClosedPnl").className="metric "+(allRealized>=0?"pos":"neg");$("sTotalPnl").className="metric "+(allRealized+f>=0?"pos":"neg");if($("accountInitialBalance")&&document.activeElement!==$("accountInitialBalance"))$("accountInitialBalance").value=initial||"";setMetric("accountCurrentBalance",initial>0?fmt(initial+allRealized+f)+" $":"—");setMetric("accountTotalPnl",fmt(r)+" $",r);setMetric("accountTotalPnlPct",pct(r),r);setMetric("accountGrossProfit",fmt(grossProfit)+" $",grossProfit);setMetric("accountGrossProfitPct",pct(grossProfit),grossProfit);setMetric("accountGrossLoss",fmt(grossLoss)+" $",grossLoss>0?-grossLoss:0);setMetric("accountGrossLossPct",initial>0?fmt(grossLoss/initial*100,2)+"%":"—",grossLoss>0?-grossLoss:0);$("accountTradeCount").textContent=c.length;$("accountWinCount").textContent=wins.length;$("accountLossCount").textContent=losses.length;setMetric("accountAvgWin",avgWin===null?"—":fmt(avgWin)+" $",avgWin);setMetric("accountAvgLoss",avgLoss===null?"—":fmt(avgLoss)+" $",avgLoss===null?undefined:-avgLoss);setMetric("accountAvgWinMarginPct",avgWinMarginPct===null?"—":fmt(avgWinMarginPct,2)+"%",avgWinMarginPct);setMetric("accountAvgLossMarginPct",avgLossMarginPct===null?"—":fmt(avgLossMarginPct,2)+"%",avgLossMarginPct===null?undefined:-avgLossMarginPct);$("accountAvgRR").textContent=avgRR===null?"—":fmtValue(avgRR)+"R";$("accountStatsRangeMessage").textContent=rangeMessage("accountStats")}
function renderGoals(k){const target=num(S.goals[k+"Target"]),rows=closedTradesInRange("goals"),actual=rows.reduce((sum,t)=>sum+num(t.netRealizedPnl),0),initial=Math.max(0,num(S.settings.accountInitialBalance)),actualPct=initial>0?actual/initial*100:0,p=target>0?actual/target*100:0,shown=Math.max(-1000,Math.min(1000,p)),bar=$(k+"Bar"),meter=bar.parentElement,amount=Math.abs(shown)/20;$(k+"Actual").value=fmt(actual);$(k+"Actual").className=actual>0?"pos":actual<0?"neg":"";$(k+"ActualPct").value=initial>0?fmt(actualPct,2):"—";$(k+"ActualPct").className=actual>0?"pos":actual<0?"neg":"";$(k+"Pct").textContent=fmt(p,2)+"٪";bar.style.left=(shown<0?50-amount:50)+"%";bar.style.width=amount+"%";bar.style.background=shown<0?"var(--r)":"var(--g)";meter.setAttribute("aria-valuenow",String(Math.round(shown)));meter.title="درصد تحقق هدف دلاری در بازه انتخابی: "+fmt(p,2)+"٪";$(k+"ProgressText").textContent=(p>0?"+":p<0?"−":"")+fmt(Math.abs(p),2)+"٪ "+(p>0?"پیشرفت":p<0?"پسرفت":"بدون تغییر");$(k+"ProgressText").className="goal-progress-value "+(p>0?"pos":p<0?"neg":"muted")}
function renderGoalRange(){const message=rangeMessage("goals");$("goalsRangeMessage").textContent=message;["daily","weekly","monthly"].forEach(renderGoals)}
function report(){const from=$("from").value,to=$("to").value,rows=S.trades.filter(t=>t.status==="بسته"&&(!from||String(t.closedAt).slice(0,10)>=from)&&(!to||String(t.closedAt).slice(0,10)<=to)),sum=rows.reduce((a,t)=>a+num(t.netRealizedPnl),0),wins=rows.filter(t=>num(t.netRealizedPnl)>0),loss=rows.filter(t=>num(t.netRealizedPnl)<0),gw=wins.reduce((a,t)=>a+num(t.netRealizedPnl),0),gl=Math.abs(loss.reduce((a,t)=>a+num(t.netRealizedPnl),0)),items=[["تعداد معاملات",rows.length],["سود خالص",fmt(sum)+" $",sum],["معاملات سودده",wins.length],["معاملات زیان‌ده",loss.length],["درصد برد",rows.length?fmt(wins.length/rows.length*100,2)+"٪":"—"],["Profit Factor",gl?fmtValue(gw/gl):gw?"∞":"—"]];$("reportStats").innerHTML=items.map(x=>"<div class=panel><small class=muted>"+x[0]+"</small><div class=metric "+(x[2]>0?"pos":x[2]<0?"neg":"")+">"+x[1]+"</div></div>").join("");$("reportRows").innerHTML=rows.map(t=>"<tr><td>"+esc(t.symbol)+"</td><td>"+esc(t.side)+"</td><td class=num "+(num(t.netRealizedPnl)>0?"pos":num(t.netRealizedPnl)<0?"neg":"")+">"+fmt(t.netRealizedPnl)+"</td><td>"+new Date(t.closedAt).toLocaleString("fa-IR")+"</td></tr>").join("")||"<tr><td colspan=4 class=empty>در این بازه معامله‌ای نیست.</td></tr>"}
function renderTrades(){const o=S.trades.filter(t=>t.status==="باز");$("openCount").textContent=o.length+" معامله باز";$("tradeList").innerHTML=o.map(t=>{const p=openNet(t),q=quote(t.symbol);return "<article class='panel trade'><div class=row><b>"+esc(t.symbol)+" <span class='pill'>"+esc(t.side)+"</span></b><strong class='metric "+(p>=0?"pos":"neg")+"'>"+fmt(p)+" $</strong></div><div class=grid three><div><small class=muted>ورود</small><div class=num>"+fmtAssetValue(t.entryPrice,t.symbol)+"</div></div><div><small class=muted>قیمت زنده</small><div class=num>"+fmtAssetValue(t.currentPrice,t.symbol)+"</div></div><div><small class=muted>حجم</small><div class=num>"+fmtValue(t.quantity)+"</div></div></div><div class=row><small class=muted>"+esc(t.priceSource||"قیمت ناموجود")+" · "+(fresh(q)?"تازه":"قدیمی/ناموجود")+"</small><button data-id='"+t.id+"'>جزئیات</button></div></article>"}).join("")||"<div class='panel empty'>هنوز معامله بازی ثبت نشده است.</div>";document.querySelectorAll("[data-id]").forEach(b=>b.onclick=()=>detail(b.dataset.id));renderHistory()}
function renderHistory(){const c=S.trades.filter(t=>t.status==="بسته").sort((a,b)=>new Date(b.closedAt)-new Date(a.closedAt));$("historyRows").innerHTML=c.map(t=>"<tr><td>"+esc(t.symbol)+"</td><td>"+esc(t.side)+"</td><td class=num>"+fmtAssetValue(t.entryPrice,t.symbol)+"</td><td class=num>"+fmtAssetValue(t.exitPrice,t.symbol)+"</td><td class=num>"+fmtValue(t.quantity)+"</td><td class=num "+(num(t.netRealizedPnl)>0?"pos":num(t.netRealizedPnl)<0?"neg":"")+" >"+fmt(t.netRealizedPnl)+"</td><td>"+new Date(t.closedAt).toLocaleString("fa-IR")+"</td><td><button data-id='"+t.id+"'>جزئیات</button></td></tr>").join("")||"<tr><td colspan=8 class=empty>معامله بسته‌شده‌ای وجود ندارد.</td></tr>";document.querySelectorAll("[data-id]").forEach(b=>b.onclick=()=>detail(b.dataset.id))}
function renderGoals(k){const t=num(S.goals[k+"Target"]),a=num(S.goals[k+"Actual"]),p=t>0?a/t*100:0,shown=Math.max(-1000,Math.min(1000,p)),bar=$(k+"Bar"),meter=bar.parentElement,amount=Math.abs(shown)/20;$(k+"Pct").textContent=fmt(p,2)+"٪";bar.style.left=(shown<0?50-amount:50)+"%";bar.style.width=amount+"%";bar.style.background=shown<0?"var(--r)":"var(--g)";meter.setAttribute("aria-valuenow",String(Math.round(shown)));meter.title="درصد تحقق هدف دلاری: "+fmt(p,2)+"٪";$(k+"ProgressText").textContent=(p>0?"+":p<0?"−":"")+fmt(Math.abs(p),2)+"٪ "+(p>0?"پیشرفت":p<0?"پسرفت":"بدون تغییر");$(k+"ProgressText").className="goal-progress-value "+(p>0?"pos":p<0?"neg":"muted")}
function report(){const from=$("from").value,to=$("to").value,rows=S.trades.filter(t=>t.status==="بسته"&&(!from||String(t.closedAt).slice(0,10)>=from)&&(!to||String(t.closedAt).slice(0,10)<=to)),sum=rows.reduce((a,t)=>a+num(t.netRealizedPnl),0),wins=rows.filter(t=>num(t.netRealizedPnl)>0),loss=rows.filter(t=>num(t.netRealizedPnl)<0),gw=wins.reduce((a,t)=>a+num(t.netRealizedPnl),0),gl=Math.abs(loss.reduce((a,t)=>a+num(t.netRealizedPnl),0)),items=[["تعداد معاملات",rows.length],["سود خالص",fmt(sum)+" $"],["معاملات سودده",wins.length],["معاملات زیان‌ده",loss.length],["درصد برد",rows.length?fmt(wins.length/rows.length*100,2)+"٪":"—"],["Profit Factor",gl?fmtValue(gw/gl):gw?"∞":"—"]];$("reportStats").innerHTML=items.map(x=>"<div class=panel><small class=muted>"+x[0]+"</small><div class=metric>"+x[1]+"</div></div>").join("");$("reportRows").innerHTML=rows.map(t=>"<tr><td>"+esc(t.symbol)+"</td><td>"+esc(t.side)+"</td><td class=num>"+fmt(t.netRealizedPnl)+"</td><td>"+new Date(t.closedAt).toLocaleString("fa-IR")+"</td></tr>").join("")||"<tr><td colspan=4 class=empty>در این بازه معامله‌ای نیست.</td></tr>"}
let performanceCalendarCursor=new Date(new Date().getFullYear(),new Date().getMonth(),1);
function renderPerformanceCalendar(){
 const year=performanceCalendarCursor.getFullYear(),month=performanceCalendarCursor.getMonth(),first=new Date(year,month,1),days=new Date(year,month+1,0).getDate(),initial=Math.max(0,num(S.settings.accountInitialBalance)),daily=new Map();
 S.trades.filter(t=>t.status==="بسته"&&t.closedAt).forEach(t=>{const stamp=new Date(t.closedAt);if(!Number.isFinite(stamp.getTime())||stamp.getFullYear()!==year||stamp.getMonth()!==month)return;const day=stamp.getDate();daily.set(day,(daily.get(day)||0)+num(t.netRealizedPnl))});
 const total=[...daily.values()].reduce((sum,value)=>sum+value,0),pct=initial>0?total/initial*100:null;
 $("performanceMonthTitle").textContent=first.toLocaleDateString("fa-IR",{year:"numeric",month:"long"});
 $("performanceMonthUsd").textContent=fmt(total)+" $";$("performanceMonthUsd").className="metric "+(total>0?"pos":total<0?"neg":"");
 $("performanceMonthPct").textContent=pct===null?"—":fmt(pct,2)+"%";$("performanceMonthPct").className="metric "+(total>0?"pos":total<0?"neg":"");
 const weekdays=["ش","ی","د","س","چ","پ","ج"],offset=(first.getDay()+1)%7,today=new Date(),todayMatch=today.getFullYear()===year&&today.getMonth()===month;
 let html=weekdays.map(day=>"<div class='calendar-weekday' role='columnheader'>"+day+"</div>").join("");
 for(let i=0;i<offset;i++)html+="<div class='calendar-day empty' aria-hidden='true'></div>";
 for(let day=1;day<=days;day++){const value=daily.get(day)||0,sign=value>0?"pos":value<0?"neg":"",dateKey=year+"-"+String(month+1).padStart(2,"0")+"-"+String(day).padStart(2,"0");html+="<div class='calendar-day "+sign+(todayMatch&&today.getDate()===day?" today":"")+"' role='gridcell' aria-label='"+dateKey+(value?"، عملکرد "+fmt(value)+" دلار":"، بدون عملکرد ثبت‌شده")+"'><span class='day-number'>"+day.toLocaleString("fa-IR")+"</span>"+(value?"<span class='day-pnl "+sign+"'>"+(value>0?"+":"")+fmt(value,2)+"</span>":"")+"</div>"}
 $("performanceCalendarGrid").innerHTML=html;
}
function movePerformanceMonth(delta){performanceCalendarCursor=new Date(performanceCalendarCursor.getFullYear(),performanceCalendarCursor.getMonth()+delta,1);renderPerformanceCalendar()}

function performanceTradePercent(t){const margin=num(t.margin);return margin>0?num(t.netRealizedPnl)/margin*100:null}
function renderPerformanceChart(){
 const from=$("performanceChartFrom").value,to=$("performanceChartTo").value,host=$("performanceChartCanvas"),canvas=$("performanceChart");
 if(from&&to&&from>to){$("performanceChartMessage").textContent="تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.";canvas.width=1;canvas.height=1;return}
 const rows=S.trades.filter(t=>t.status==="بسته"&&t.closedAt).map(t=>({date:new Date(t.closedAt),value:performanceTradePercent(t),symbol:String(t.symbol||"")})).filter(x=>Number.isFinite(x.date.getTime())&&x.value!==null&&(!from||x.date.toISOString().slice(0,10)>=from)&&(!to||x.date.toISOString().slice(0,10)<=to)).sort((a,b)=>a.date-b.date);
 const width=Math.max(320,host.clientWidth||640),height=320,dpr=window.devicePixelRatio||1;
 canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);canvas.style.width="100%";canvas.style.height="100%";
 const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);ctx.clearRect(0,0,width,height);
 const pad={left:58,right:18,top:18,bottom:48},cw=width-pad.left-pad.right,ch=height-pad.top-pad.bottom;
 ctx.font="11px Tahoma";ctx.textAlign="right";ctx.textBaseline="middle";ctx.fillStyle="#91a2ba";ctx.strokeStyle="#263750";ctx.lineWidth=1;
 if(!rows.length){$("performanceChartMessage").textContent="در بازه انتخاب‌شده معامله بسته‌شده‌ای با مارجین معتبر وجود ندارد.";ctx.textAlign="center";ctx.fillText("داده‌ای برای نمایش وجود ندارد",width/2,height/2);return}
 const values=rows.map(x=>x.value),min=Math.min(0,...values),max=Math.max(0,...values),span=max-min||1,extra=span*.12,low=min-extra,high=max+extra;
 const y=v=>pad.top+(high-v)/(high-low)*ch,x=i=>pad.left+(rows.length===1?cw/2:i*cw/(rows.length-1));
 for(let i=0;i<=4;i++){const value=high-(high-low)*i/4,yy=y(value);ctx.beginPath();ctx.moveTo(pad.left,yy);ctx.lineTo(width-pad.right,yy);ctx.stroke();ctx.fillText(value.toFixed(2)+"%",pad.left-8,yy)}
 const zeroY=y(0);ctx.strokeStyle="#91a2ba";ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(pad.left,zeroY);ctx.lineTo(width-pad.right,zeroY);ctx.stroke();ctx.setLineDash([]);
 if(rows.length>1){for(let i=1;i<rows.length;i++){ctx.beginPath();ctx.moveTo(x(i-1),y(rows[i-1].value));ctx.lineTo(x(i),y(rows[i].value));ctx.strokeStyle=rows[i].value>=0?"#16c784":"#ea5b68";ctx.lineWidth=2;ctx.stroke()}}
 rows.forEach((row,i)=>{ctx.beginPath();ctx.arc(x(i),y(row.value),3.5,0,Math.PI*2);ctx.fillStyle=row.value>0?"#16c784":row.value<0?"#ea5b68":"#91a2ba";ctx.fill()});
 ctx.textAlign="center";ctx.textBaseline="top";ctx.fillStyle="#91a2ba";
 const labels=[rows[0],rows[Math.floor((rows.length-1)/2)],rows[rows.length-1]];
 labels.forEach((row,i)=>{const xx=rows.length===1?x(0):[x(0),x(Math.floor((rows.length-1)/2)),x(rows.length-1)][i];ctx.fillText(row.date.toLocaleDateString("fa-IR"),xx,height-pad.bottom+12)});
 ctx.save();ctx.translate(14,pad.top+ch/2);ctx.rotate(-Math.PI/2);ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#fff";ctx.fillText("درصد سود و زیان",0,0);ctx.restore();
 $("performanceChartMessage").textContent=rows.length+" معامله در بازه انتخاب‌شده · محور افقی: زمان بسته‌شدن معامله · محور عمودی: بازده هر معامله نسبت به مارجین";
}

function render(){renderQuotes();renderPrecisionSamples();renderTrades();renderStats();renderGoalRange();report();renderPerformanceCalendar();renderPerformanceChart()}
function values(){return {symbol:$("symbol").value,side:$("side").value,entry:num($("entry").value),qty:num($("qty").value),margin:num($("margin").value),lev:num($("lev").value),tp:num($("tp").value),sl:num($("sl").value),feeIn:num($("feeIn").value),feeOut:num($("feeOut").value),funding:num($("funding").value)}}
function calc(){const f=values(),q=quote(f.symbol),p=q?q.price:0,d=dir(f.side),valid=f.entry>0&&f.qty>0,fl=valid&&p?(p-f.entry)*f.qty*d-f.feeIn-f.feeOut-f.funding:null,tp=valid&&f.tp?(f.tp-f.entry)*f.qty*d:null,sl=valid&&f.sl?(f.sl-f.entry)*f.qty*d:null,tv=tp!==null&&(f.side==="فروش"?f.tp<f.entry:f.tp>f.entry),sv=sl!==null&&(f.side==="فروش"?f.sl>f.entry:f.sl<f.entry),riskv=sv?Math.abs(sl):null,rewardv=tv?Math.abs(tp):null,rr=riskv>0&&rewardv!==null?rewardv/riskv:null,liq=f.entry>0&&f.lev>1?(f.side==="فروش"?f.entry*(1+1/f.lev):f.entry*(1-1/f.lev)):null,pct=x=>f.margin>0?x/f.margin*100:null;$("symbolTitle").textContent=f.symbol||"نماد انتخاب نشده";$("current").textContent=p?fmtAssetValue(p,f.symbol):"—";$("quoteStatus").textContent=q?q.source+" · "+q.priceKind+" · "+(fresh(q)?"قیمت تازه":"قیمت قدیمی"):"قیمت زنده موجود نیست";$("cPnl").textContent=fl===null?"—":fmt(fl)+" $";$("cPnl").className="metric "+(fl>=0?"pos":"neg");$("cMargin").textContent=p&&f.qty&&f.lev>0?fmt(p*f.qty/f.lev)+" $":"—";$("cLiq").textContent=liq?fmtAssetValue(liq,f.symbol):"—";$("cTp").textContent=tv?fmt(tp)+" $ | "+(pct(tp)===null?"—":fmt(pct(tp),2)+"٪"):"—";$("cSl").textContent=sv?fmt(sl)+" $ | "+(pct(sl)===null?"—":fmt(Math.abs(pct(sl)),2)+"٪"):"—";$("cRr").textContent=rr===null?"—":fmtValue(rr)}
function show(page){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===page));document.querySelectorAll(".nav button").forEach(x=>x.classList.toggle("active",x.dataset.page===page));if(page==="dashboard")render();if(page==="open")renderTrades();if(page==="history")renderHistory();if(page==="reports")report();if(page==="settings")renderPrecisionSamples()}
function detail(id){const t=S.trades.find(x=>x.id===id);if(!t)return;S.selected=id;const q=quote(t.symbol),isOpen=t.status==="باز",p=isOpen?(q?q.price:num(t.currentPrice)):num(t.exitPrice),g=isOpen?gross(t,p):num(t.realizedPnl),net=isOpen?g-fees(t):num(t.netRealizedPnl),items=[["وضعیت",t.status],["جهت",t.side],["نوع قرارداد",t.tradeType||"Perpetual"],["قیمت ورود",fmtAssetValue(t.entryPrice,t.symbol)],["قیمت فعلی/خروج",fmtAssetValue(p,t.symbol)],["حجم",fmtValue(t.quantity)],["مارجین",fmt(t.margin)],["اهرم",fmtValue(t.leverage)],["حد سود",fmtAssetValue(t.takeProfitPrice,t.symbol)],["حد ضرر",fmtAssetValue(t.stopLossPrice,t.symbol)],["منبع قیمت",t.priceSource||"—"],["سود/زیان ناخالص",fmt(g),g],["سود/زیان خالص",fmt(net),net],["بازده نسبت به مارجین",t.margin>0?fmt(net/t.margin*100,2)+"٪":"—",t.margin>0?net:undefined],["ارزش اسمی زنده",fmt(p*t.quantity)],["مارجین اولیه تخمینی",fmt(t.leverage>0?p*t.quantity/t.leverage:t.margin)],["ریسک اولیه",risk(t)===null?"—":fmt(risk(t))],["بازده اولیه",reward(t)===null?"—":fmt(reward(t))],["نسبت ریسک به بازده",ratio(t)===null?"—":fmtValue(ratio(t))],["ریسک باقی‌مانده",risk(t,p)===null?"—":fmt(risk(t,p))],["بازده باقی‌مانده",reward(t,p)===null?"—":fmt(reward(t,p))],["نسبت ریسک به بازده فعلی",ratio(t,p)===null?"—":fmtValue(ratio(t,p))],["کارمزد ورود",fmt(t.entryFee)],["کارمزد خروج",fmt(t.exitFee)],["فاندینگ",fmt(t.fundingFees)],["زمان ثبت",new Date(t.createdAt).toLocaleString("fa-IR")],["زمان بستن",t.closedAt?new Date(t.closedAt).toLocaleString("fa-IR"):"—"]];$("detailBody").innerHTML="<h2>"+esc(t.symbol)+"</h2><div class=detailgrid>"+items.map(x=>"<div class=item><small>"+esc(x[0])+"</small><strong class='"+(x[2]>0?"pos":x[2]<0?"neg":"")+"'>"+esc(x[1])+"</strong></div>").join("")+"</div><div class=notice>محاسبات بر مبنای قرارداد خطی و حجم برحسب واحد دارایی پایه است. تخمین مارجین و لیکوئید جایگزین مشخصات واقعی صرافی نیست.</div><div class=grid two><div class=field><label>اشتباهات معاملاتی</label><textarea id=dErrors>"+esc(t.errors||"")+"</textarea></div><div class=field><label>تجربیات معامله</label><textarea id=dExp>"+esc(t.experiences||"")+"</textarea></div><div class=field style='grid-column:1/-1'><label>یادداشت‌ها</label><textarea id=dNotes>"+esc(t.notes||"")+"</textarea></div></div><div class=field style='margin-top:10px'><label>تصاویر و فایل‌های پیوست (حداکثر ۲ مگابایت برای هر فایل)</label><input type=file id=files multiple><div id=attachments class=actions>"+(t.attachments||[]).map((a,i)=>"<span class=file>"+esc(a.name||"فایل "+(i+1))+"</span>").join("")+"</div></div><div class=actions style='margin-top:12px'><button id=saveNotes class=primary>ذخیره یادداشت‌ها</button>"+(isOpen?"<button id=close class=bad>بستن معامله با قیمت زنده</button>":"")+"</div>";show("detail");$("saveNotes").onclick=()=>{t.errors=$("dErrors").value;t.experiences=$("dExp").value;t.notes=$("dNotes").value;persist();$("backupMsg").textContent="یادداشت‌ها ذخیره شد."};$("files").onchange=async e=>{t.attachments=t.attachments||[];for(const f of e.target.files){if(f.size>2*1024*1024){alert("حجم هر فایل باید حداکثر ۲ مگابایت باشد.");continue}const data=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});t.attachments.push({name:f.name,type:f.type,data:data})}persist();detail(id)};if(isOpen)$("close").onclick=()=>closeTrade(t.id)}
function closeTrade(id){const t=S.trades.find(x=>x.id===id),q=quote(t.symbol);if(!q||!fresh(q)){alert("برای بستن معامله، قیمت زنده و تازه لازم است.");return}if(!confirm("معامله "+t.symbol+" با قیمت "+fmtAssetValue(q.price,t.symbol)+" بسته شود؟"))return;t.exitPrice=q.price;t.closedAt=now();t.closeReason="بستن دستی";t.realizedPnl=gross(t,q.price);t.netRealizedPnl=t.realizedPnl-fees(t);t.status="بسته";t.currentPrice=q.price;persist();render();show("open")}
function saveTrade(){const f=values(),q=quote(f.symbol),err=!f.symbol||!f.entry||!f.qty?"نماد، قیمت ورود و حجم معتبر لازم است.":f.sl>0&&(f.side==="فروش"?f.sl<=f.entry:f.sl>=f.entry)?"حد ضرر برای جهت انتخاب‌شده معتبر نیست.":f.tp>0&&(f.side==="فروش"?f.tp>=f.entry:f.tp<=f.entry)?"حد سود برای جهت انتخاب‌شده معتبر نیست.":[f.feeIn,f.feeOut,f.funding].some(x=>x<0)?"کارمزد و فاندینگ نمی‌توانند منفی باشند.":$("lev").value.trim()&&f.lev<=0?"اهرم باید بزرگ‌تر از صفر باشد.":!q||!fresh(q)?"برای این نماد قیمت زنده و تازه دریافت نشده است؛ معامله ذخیره نشد.":"";if(err){$("formMessage").textContent=err;return}const t={id:crypto.randomUUID(),symbol:norm(f.symbol),side:f.side,tradeType:"Perpetual",entryPrice:f.entry,exitPrice:0,quantity:f.qty,margin:f.margin,leverage:f.lev,entryFee:f.feeIn,exitFee:f.feeOut,fundingFees:f.funding,realizedPnl:0,netRealizedPnl:0,closeReason:"",closedAt:null,errors:"",experiences:"",notes:"",attachments:[],currentPrice:q.price,priceUpdatedAt:q.updatedAt,priceSource:q.source+" / "+q.priceKind,takeProfitPrice:f.tp,stopLossPrice:f.sl,createdAt:now(),status:"باز"};S.trades.unshift(t);persist();resetForm();render();$("tradeForm").classList.add("hidden");$("tradeList").classList.remove("hidden")}
function resetForm(){["symbol","entry","qty","tp","sl"].forEach(x=>$(x).value="");["margin","lev","feeIn","feeOut","funding"].forEach((x,i)=>$(x).value=["100","1","0","0","0"][i]);$("side").value="خرید";$("formMessage").textContent="";calc()}
function bind(){$("performancePrevMonth").onclick=()=>movePerformanceMonth(-1);$("performanceNextMonth").onclick=()=>movePerformanceMonth(1);["performanceChartFrom","performanceChartTo"].forEach(id=>$(id).addEventListener("change",renderPerformanceChart));window.addEventListener("resize",()=>{if($("dashboard").classList.contains("active"))renderPerformanceChart()});document.querySelectorAll(".nav button").forEach(b=>b.onclick=()=>show(b.dataset.page));document.querySelectorAll("#journalSubnav button").forEach(b=>b.onclick=()=>{document.querySelectorAll("#journalSubnav button").forEach(x=>{const active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-selected",String(active))});document.querySelectorAll(".journal-view").forEach(x=>x.classList.toggle("active",x.id===b.dataset.journalTab))});$("refresh").onclick=refresh;$("search").oninput=renderQuotes;bindMarketCategories();$("runMarketDiagnostics").onclick=runMarketDiagnostics;$("new").onclick=()=>{$("tradeForm").classList.remove("hidden");$("tradeList").classList.add("hidden");resetForm()};$("cancel").onclick=()=>{$("tradeForm").classList.add("hidden");$("tradeList").classList.remove("hidden")};["symbol","side","entry","qty","margin","lev","tp","sl","feeIn","feeOut","funding"].forEach(id=>$(id).addEventListener("input",calc));$("usePrice").onclick=()=>{const q=quote($("symbol").value);if(q&&fresh(q)){$("entry").value=q.price;calc()}else $("formMessage").textContent="قیمت زنده تازه در دسترس نیست."};$("calcQty").onclick=()=>{const f=values();if(f.margin>0&&f.lev>0)$("qty").value=f.margin*f.lev;calc()};$("save").onclick=saveTrade;$("back").onclick=()=>show("open");["goals","accountStats"].forEach(prefix=>["From","To"].forEach(suffix=>$(prefix+suffix).addEventListener("change",()=>{if(prefix==="goals")renderGoalRange();else renderStats()})));$("accountInitialBalance").value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";$("accountInitialBalance").onchange=e=>{const value=Number(e.target.value);if(!Number.isFinite(value)||value<0){e.target.value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";return}S.settings.accountInitialBalance=value;persist();renderStats()};$("apply").onclick=report;["daily","weekly","monthly"].forEach(k=>["Target","TargetPct"].forEach(s=>$(k+s).oninput=()=>{S.goals[k+s]=num($(k+s).value);persist();renderGoals(k)}));$("export").onclick=()=>{const b=new Blob([JSON.stringify({version:1,trades:S.trades,settings:S.settings,goals:S.goals,exportedAt:now()},null,2)],{type:"application/json"}),u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="journal-trade-backup.json";a.click();URL.revokeObjectURL(u)};$("import").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const x=JSON.parse(await f.text());if(!Array.isArray(x.trades))throw Error("فایل معتبر نیست");if(!confirm("اطلاعات فعلی با نسخه پشتیبان جایگزین شود؟"))return;S.trades=x.trades;S.settings=Object.assign(S.settings,x.settings||{});S.goals=Object.assign(S.goals,x.goals||{});persist();location.reload()}catch(err){$("backupMsg").textContent="بازیابی ناموفق: "+err.message}};$("settingPrecision").value=String(S.settings.precision);renderPrecisionSamples();const savedInterval=num(S.settings.interval);$("interval").value=Number.isInteger(savedInterval)&&savedInterval>=1&&savedInterval<=3600?String(savedInterval):"";$("interval").onchange=e=>{const raw=e.target.value.trim();if(raw===""){S.settings.interval=null;$("intervalMessage").textContent="مقدار پیش‌فرض ۵ ثانیه فعال شد.";scheduleRefresh();persist();return}const seconds=Number(raw);if(!Number.isInteger(seconds)||seconds<1||seconds>3600){$("intervalMessage").textContent="عدد صحیح بین ۱ تا ۳۶۰۰ وارد کن.";$("interval").value=Number.isInteger(num(S.settings.interval))?String(S.settings.interval):"";return}S.settings.interval=seconds;$("intervalMessage").textContent="قیمت‌ها هر "+seconds+" ثانیه به‌روزرسانی می‌شوند.";scheduleRefresh();persist()};$("settingPrecision").onchange=e=>{const value=Number(e.target.value);if(!Number.isInteger(value)||value<0||value>10)return;S.settings.precision=value;persist();renderPrecisionSamples();render();calc();if(S.selected&&$("detail").classList.contains("active"))detail(S.selected)};}

let lbankSymbols=[],lbankSelected="",lbankSymbolsLoaded=false,lbankChartLoading=false;
function lbankRows(response){
 const data=response?.data;
 if(Array.isArray(data))return data;
 if(Array.isArray(data?.list))return data.list;
 if(Array.isArray(response?.list))return response.list;
 return [];
}
function lbankSymbolCode(symbol){return String(symbol||"").replace(/[_-]/g,"").toUpperCase()}
function lbankRenderSymbols(){
 const query=norm($("lbankSymbolSearch").value);
 const rows=lbankSymbols.filter(item=>{
  const symbol=String(item.symbol||"");
  return !query||norm(symbol).includes(query)||norm(item.baseCoin||"").includes(query)||norm(item.quoteCoin||"").includes(query);
 }).slice(0,60);
 $("lbankSymbolResults").innerHTML=rows.map(item=>{
  const symbol=String(item.symbol||"");
  return "<button type='button' class='lbank-symbol-button "+(symbol===lbankSelected?"active":"")+"' data-lbank-symbol='"+esc(symbol)+"'><b>"+esc(lbankSymbolCode(symbol))+"</b><small>"+esc((item.baseCoin||"")+" / "+(item.quoteCoin||"")+" · "+(item.category||$("lbankCategory").value))+"</small></button>";
 }).join("")||"<div class='empty muted'>نمادی با این عبارت پیدا نشد.</div>";
 $("lbankSymbolResults").querySelectorAll("[data-lbank-symbol]").forEach(button=>{
  button.onclick=()=>lbankSelectSymbol(button.dataset.lbankSymbol);
 });
}
async function lbankLoadSymbols(){
 const category=$("lbankCategory").value;
 $("lbankChartStatus").textContent="در حال دریافت فهرست نمادها از LBank…";
 $("lbankSymbolResults").innerHTML="<div class='empty'>در حال دریافت نمادها…</div>";
 try{
  const response=await lbankRequest("/api/v3/market/symbols",{category});
  const rows=lbankRows(response);
  lbankSymbols=rows.filter(item=>item&&item.symbol&&String(item.status||"online").toLowerCase()==="online"&&(item.state===undefined||Number(item.state)===1));
  lbankSymbols.sort((a,b)=>String(a.symbol).localeCompare(String(b.symbol)));
  lbankSymbolsLoaded=true;
  lbankRenderSymbols();
  $("lbankChartStatus").textContent=lbankSymbols.length+" نماد فعال از LBank دریافت شد.";
 }catch(error){
  lbankSymbolsLoaded=false;
  $("lbankChartStatus").textContent="دریافت نمادها ناموفق بود: "+(error.message||error);
  $("lbankSymbolResults").innerHTML="<div class='empty'>فهرست نمادها دریافت نشد. جزئیات خطا در همین بخش نمایش داده شده است.</div>";
 }
}
function lbankDrawCandles(rows){
 const host=$("lbankChartCanvas"),width=host.clientWidth||900,height=440,dpr=window.devicePixelRatio||1;
 host.innerHTML="";
 const canvas=document.createElement("canvas");
 canvas.width=width*dpr;canvas.height=height*dpr;canvas.style.width="100%";canvas.style.height=height+"px";host.appendChild(canvas);
 const ctx=canvas.getContext("2d");ctx.scale(dpr,dpr);
 const data=rows.map(row=>({
  time:Number(row.timestamp??row.ts??row[0]),
  open:Number(row.open??row[1]),high:Number(row.high??row[2]),
  low:Number(row.low??row[3]),close:Number(row.close??row[4])
 })).filter(item=>[item.time,item.open,item.high,item.low,item.close].every(Number.isFinite)).sort((a,b)=>a.time-b.time);
 if(!data.length){host.innerHTML="<div class='empty'>داده کندل معتبر برای این نماد وجود ندارد.</div>";return}
 const padding={left:12,right:82,top:18,bottom:26},chartWidth=width-padding.left-padding.right,chartHeight=height-padding.top-padding.bottom;
 const min=Math.min(...data.map(item=>item.low)),max=Math.max(...data.map(item=>item.high)),range=max-min||Math.max(Math.abs(max)*.001,1);
 const y=value=>padding.top+(max-value)/range*chartHeight;
 ctx.font="11px Tahoma";ctx.strokeStyle="#263750";ctx.fillStyle="#91a2ba";
 for(let index=0;index<=5;index++){
  const yy=padding.top+chartHeight*index/5,value=max-range*index/5;
  ctx.beginPath();ctx.moveTo(padding.left,yy);ctx.lineTo(width-padding.right,yy);ctx.stroke();
  ctx.fillText(fmtValue(value),width-padding.right+6,yy+4);
 }
 const step=chartWidth/data.length,barWidth=Math.max(1,Math.min(12,step*.68));
 data.forEach((item,index)=>{
  const x=padding.left+index*step+step/2,up=item.close>=item.open,color=up?"#16c784":"#ea5b68";
  ctx.strokeStyle=color;ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(x,y(item.high));ctx.lineTo(x,y(item.low));ctx.stroke();
  const top=y(Math.max(item.open,item.close)),bottom=y(Math.min(item.open,item.close));
  ctx.fillRect(x-barWidth/2,top,barWidth,Math.max(1,bottom-top));
 });
 const toDate=value=>new Date(value<1e12?value*1000:value).toLocaleDateString("fa-IR");
 ctx.fillStyle="#91a2ba";ctx.fillText(toDate(data[0].time),padding.left,height-7);
 ctx.fillText(toDate(data[data.length-1].time),Math.max(padding.left,width-padding.right-90),height-7);
}
async function lbankLoadChart(){
 if(!lbankSelected||lbankChartLoading)return;
 lbankChartLoading=true;
 const category=$("lbankCategory").value,interval=$("lbankInterval").value;
 $("lbankSelectedSymbol").textContent=lbankSymbolCode(lbankSelected)+" · "+(category==="linear"?"فیوچرز":"اسپات");
 $("lbankChartStatus").textContent="در حال دریافت کندل‌های واقعی از LBank…";
 $("lbankChartCanvas").innerHTML="<div class='empty'>در حال دریافت نمودار…</div>";
 try{
  const response=await lbankRequest("/api/v3/market/kline",{category,symbol:lbankSelected,interval,limit:300});
  const rows=lbankRows(response);
  if(!rows.length)throw Error("پاسخ API فاقد کندل است");
  lbankDrawCandles(rows);
  $("lbankChartStatus").textContent=rows.length+" کندل از API رسمی LBank · بازه "+interval+" · "+new Date().toLocaleTimeString("fa-IR");
 }catch(error){
  $("lbankChartStatus").textContent="دریافت نمودار ناموفق بود: "+(error.message||error);
  $("lbankChartCanvas").innerHTML="<div class='empty'>نمودار دریافت نشد. خطای بالا را بررسی کن.</div>";
 }finally{lbankChartLoading=false}
}
function lbankSelectSymbol(symbol){lbankSelected=symbol;lbankRenderSymbols();lbankLoadChart()}
function bindLbankChart(){
 $("lbankSymbolSearch").oninput=lbankRenderSymbols;
 $("lbankCategory").onchange=()=>{
  lbankSelected="";lbankSymbols=[];lbankSymbolsLoaded=false;
  $("lbankSelectedSymbol").textContent="نمادی انتخاب نشده";
  $("lbankChartCanvas").innerHTML="<div class='empty'>بازار جدید را جست‌وجو و نماد را انتخاب کنید.</div>";
  lbankLoadSymbols();
 };
 $("lbankInterval").onchange=lbankLoadChart;
 $("lbankReloadChart").onclick=lbankLoadChart;
 document.querySelector('[data-page="lbankChart"]').addEventListener("click",()=>{
  if(!lbankSymbolsLoaded)lbankLoadSymbols();
 });
 window.addEventListener("resize",()=>{if(lbankSelected)lbankLoadChart()});
}
function init(){load();bind();bindLbankChart();["daily","weekly","monthly"].forEach(k=>{["Target","Actual"].forEach(s=>$(k+s).value=S.goals[k+s]);renderGoals(k)});$("symbols").innerHTML=[...new Set(S.trades.map(t=>t.symbol))].map(s=>"<option value='"+esc(s)+"'>").join("");render();refresh();scheduleRefresh();setInterval(renderQuotes,1000)}
init();
