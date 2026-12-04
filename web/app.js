import { createLbankChart } from "./modules/lbank-chart.js";
import { createMarketFeed } from "./modules/market-feed.js";
import { createTradeOperations } from "./modules/trade-operations.js";
import { createMarketPrices } from "./modules/market-prices.js";
import { createPersistence } from "./modules/core.js";
import { num, fmt, esc, norm, now, dir, priceShape, gross, fees, openNet, risk, reward, ratio } from "./modules/core.js";
"use strict";
const KEY="journalTrade.web.v1",S={trades:[],quotes:[],settings:{precision:2,interval:null,marketCategories:{groups:[],assignments:{}}},goals:{dailyTarget:100,dailyTargetPct:0,dailyActual:0,dailyActualPct:0,weeklyTarget:500,weeklyTargetPct:0,weeklyActual:0,weeklyActualPct:0,monthlyTarget:2000,monthlyTargetPct:0,monthlyActual:0,monthlyActualPct:0},selected:null,timer:null,busy:false,lbankSymbols:[],lbankMeta:new Map(),lbankError:"",lbankLastSuccessAt:0,lbankFailures:0};
const $=id=>document.getElementById(id),fmtValue=(v,d=S.settings.precision)=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{maximumFractionDigits:Math.max(0,Math.min(10,Number(d)||0))}):"—",fmtAssetValue=(v,symbol)=>{const q=quote(symbol),shape=priceShape(v,q&&q.priceText),rules=S.settings.precisionRules||{},raw=shape&&rules[shape.key],digits=Number(raw);return Number.isInteger(digits)&&digits>=0&&digits<=10&&Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}):fmtValue(v)},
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

function ensureMarketCategoryState(){
 const current=S.settings.marketCategories&&typeof S.settings.marketCategories==="object"?S.settings.marketCategories:{};
 const groups=Array.isArray(current.groups)?current.groups:[];
 const validGroups=groups.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"&&item.name.trim()).map(item=>({id:item.id,name:item.name.trim(),color:/^#[0-9a-f]{6}$/i.test(item.color||"")?item.color:"#3985ff"}));
 const validIds=new Set(validGroups.map(item=>item.id)),assignments=current.assignments&&typeof current.assignments==="object"&&!Array.isArray(current.assignments)?current.assignments:{},cleanAssignments={};
 Object.entries(assignments).forEach(([symbol,id])=>{const key=norm(symbol);if(key&&validIds.has(id))cleanAssignments[key]=id});
 S.settings.marketCategories={groups:validGroups,assignments:cleanAssignments};
}
const {persist,load}=createPersistence({KEY,S,num,now,ensureMarketCategoryState});
const marketPrices=createMarketPrices({$,S,norm,esc,fmtAssetValue,fresh,quoteAge,persist,ensureMarketCategoryState});
const {renderQuotes,bindMarketCategories}=marketPrices;
const marketFeed=createMarketFeed({$,S,num,norm,now,persist,render,quote});
const {getLbank,getBiQuote,refresh,scheduleRefresh,effectiveRefreshMs}=marketFeed;
const tradeOperations=createTradeOperations({$,S,num,norm,now,dir,quote,fresh,fmtAssetValue,fmtValue,fmt,esc,openNet,gross,fees,risk,reward,ratio,persist,render,show});
const {values,calc,renderTrades,renderHistory,detail,closeTrade,saveTrade,resetForm}=tradeOperations;

function quoteAge(q){const stamp=Date.parse(q.receivedAt||q.updatedAt||"");if(!Number.isFinite(stamp))return "نامشخص";const seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));return seconds===0?"همین الان":seconds.toLocaleString("fa-IR")+" ثانیه پیش"}
function closedTradesInRange(prefix){const from=$(prefix+"From").value,to=$(prefix+"To").value;if(from&&to&&from>to)return [];return S.trades.filter(t=>{if(t.status!=="بسته"||!t.closedAt)return false;const stamp=new Date(t.closedAt);if(!Number.isFinite(stamp.getTime()))return false;const day=stamp.toISOString().slice(0,10);return (!from||day>=from)&&(!to||day<=to)})}
function rangeMessage(prefix){const from=$(prefix+"From").value,to=$(prefix+"To").value;return from&&to&&from>to?"تاریخ شروع نمی‌تواند بعد از تاریخ پایان باشد.":from||to?"نتایج فقط برای بازه انتخاب‌شده نمایش داده می‌شوند.":"تمام سوابق معاملاتی نمایش داده می‌شوند."}
function renderStats(){const o=S.trades.filter(t=>t.status==="باز"),allClosed=S.trades.filter(t=>t.status==="بسته"),f=o.reduce((a,t)=>a+openNet(t),0),allRealized=allClosed.reduce((a,t)=>a+num(t.netRealizedPnl),0),initial=Math.max(0,num(S.settings.accountInitialBalance)),c=closedTradesInRange("accountStats"),r=c.reduce((a,t)=>a+num(t.netRealizedPnl),0),wins=c.filter(t=>num(t.netRealizedPnl)>0),losses=c.filter(t=>num(t.netRealizedPnl)<0),grossProfit=wins.reduce((a,t)=>a+num(t.netRealizedPnl),0),grossLoss=Math.abs(losses.reduce((a,t)=>a+num(t.netRealizedPnl),0)),avgWin=wins.length?grossProfit/wins.length:null,avgLoss=losses.length?grossLoss/losses.length:null,winMarginPct=wins.filter(t=>num(t.margin)>0),lossMarginPct=losses.filter(t=>num(t.margin)>0),avgWinMarginPct=winMarginPct.length?winMarginPct.reduce((a,t)=>a+num(t.netRealizedPnl)/num(t.margin)*100,0)/winMarginPct.length:null,avgLossMarginPct=lossMarginPct.length?lossMarginPct.reduce((a,t)=>a+Math.abs(num(t.netRealizedPnl))/num(t.margin)*100,0)/lossMarginPct.length:null,rrValues=c.map(t=>ratio(t)).filter(v=>Number.isFinite(v)&&v>=0),avgRR=rrValues.length?rrValues.reduce((a,v)=>a+v,0)/rrValues.length:null,pct=v=>initial>0?fmt(v/initial*100,2)+"%":"—",setMetric=(id,value,sign)=>{$(id).textContent=value;$(id).className="metric "+(sign===undefined?"":sign>0?"pos":sign<0?"neg":"")};$("sOpen").textContent=o.length;$("sClosed").textContent=allClosed.length;$("sFloat").textContent=fmt(f);$("sReal").textContent=fmt(allRealized);$("sOpenPnl").textContent=fmt(f)+" $";$("sClosedPnl").textContent=fmt(allRealized)+" $";$("sTotalPnl").textContent=fmt(allRealized+f)+" $";$("sFloat").className="metric "+(f>=0?"pos":"neg");$("sReal").className="metric "+(allRealized>=0?"pos":"neg");$("sOpenPnl").className="metric "+(f>=0?"pos":"neg");$("sClosedPnl").className="metric "+(allRealized>=0?"pos":"neg");$("sTotalPnl").className="metric "+(allRealized+f>=0?"pos":"neg");if($("accountInitialBalance")&&document.activeElement!==$("accountInitialBalance"))$("accountInitialBalance").value=initial||"";setMetric("accountCurrentBalance",initial>0?fmt(initial+allRealized+f)+" $":"—");setMetric("accountTotalPnl",fmt(r)+" $",r);setMetric("accountTotalPnlPct",pct(r),r);setMetric("accountGrossProfit",fmt(grossProfit)+" $",grossProfit);setMetric("accountGrossProfitPct",pct(grossProfit),grossProfit);setMetric("accountGrossLoss",fmt(grossLoss)+" $",grossLoss>0?-grossLoss:0);setMetric("accountGrossLossPct",initial>0?fmt(grossLoss/initial*100,2)+"%":"—",grossLoss>0?-grossLoss:0);$("accountTradeCount").textContent=c.length;$("accountWinCount").textContent=wins.length;$("accountLossCount").textContent=losses.length;setMetric("accountAvgWin",avgWin===null?"—":fmt(avgWin)+" $",avgWin);setMetric("accountAvgLoss",avgLoss===null?"—":fmt(avgLoss)+" $",avgLoss===null?undefined:-avgLoss);setMetric("accountAvgWinMarginPct",avgWinMarginPct===null?"—":fmt(avgWinMarginPct,2)+"%",avgWinMarginPct);setMetric("accountAvgLossMarginPct",avgLossMarginPct===null?"—":fmt(avgLossMarginPct,2)+"%",avgLossMarginPct===null?undefined:-avgLossMarginPct);$("accountAvgRR").textContent=avgRR===null?"—":fmtValue(avgRR)+"R";$("accountStatsRangeMessage").textContent=rangeMessage("accountStats")}
function renderGoals(k){const target=num(S.goals[k+"Target"]),rows=closedTradesInRange("goals"),actual=rows.reduce((sum,t)=>sum+num(t.netRealizedPnl),0),initial=Math.max(0,num(S.settings.accountInitialBalance)),actualPct=initial>0?actual/initial*100:0,p=target>0?actual/target*100:0,shown=Math.max(-1000,Math.min(1000,p)),bar=$(k+"Bar"),meter=bar.parentElement,amount=Math.abs(shown)/20;$(k+"Actual").value=fmt(actual);$(k+"Actual").className=actual>0?"pos":actual<0?"neg":"";$(k+"ActualPct").value=initial>0?fmt(actualPct,2):"—";$(k+"ActualPct").className=actual>0?"pos":actual<0?"neg":"";$(k+"Pct").textContent=fmt(p,2)+"٪";bar.style.left=(shown<0?50-amount:50)+"%";bar.style.width=amount+"%";bar.style.background=shown<0?"var(--r)":"var(--g)";meter.setAttribute("aria-valuenow",String(Math.round(shown)));meter.title="درصد تحقق هدف دلاری در بازه انتخابی: "+fmt(p,2)+"٪";$(k+"ProgressText").textContent=(p>0?"+":p<0?"−":"")+fmt(Math.abs(p),2)+"٪ "+(p>0?"پیشرفت":p<0?"پسرفت":"بدون تغییر");$(k+"ProgressText").className="goal-progress-value "+(p>0?"pos":p<0?"neg":"muted")}
function renderGoalRange(){const message=rangeMessage("goals");$("goalsRangeMessage").textContent=message;["daily","weekly","monthly"].forEach(renderGoals)}
function report(){const from=$("from").value,to=$("to").value,rows=S.trades.filter(t=>t.status==="بسته"&&(!from||String(t.closedAt).slice(0,10)>=from)&&(!to||String(t.closedAt).slice(0,10)<=to)),sum=rows.reduce((a,t)=>a+num(t.netRealizedPnl),0),wins=rows.filter(t=>num(t.netRealizedPnl)>0),loss=rows.filter(t=>num(t.netRealizedPnl)<0),gw=wins.reduce((a,t)=>a+num(t.netRealizedPnl),0),gl=Math.abs(loss.reduce((a,t)=>a+num(t.netRealizedPnl),0)),items=[["تعداد معاملات",rows.length],["سود خالص",fmt(sum)+" $",sum],["معاملات سودده",wins.length],["معاملات زیان‌ده",loss.length],["درصد برد",rows.length?fmt(wins.length/rows.length*100,2)+"٪":"—"],["Profit Factor",gl?fmtValue(gw/gl):gw?"∞":"—"]];$("reportStats").innerHTML=items.map(x=>"<div class=panel><small class=muted>"+x[0]+"</small><div class=metric "+(x[2]>0?"pos":x[2]<0?"neg":"")+">"+x[1]+"</div></div>").join("");$("reportRows").innerHTML=rows.map(t=>"<tr><td>"+esc(t.symbol)+"</td><td>"+esc(t.side)+"</td><td class=num "+(num(t.netRealizedPnl)>0?"pos":num(t.netRealizedPnl)<0?"neg":"")+">"+fmt(t.netRealizedPnl)+"</td><td>"+new Date(t.closedAt).toLocaleString("fa-IR")+"</td></tr>").join("")||"<tr><td colspan=4 class=empty>در این بازه معامله‌ای نیست.</td></tr>"}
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
function show(page){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===page));document.querySelectorAll(".nav button").forEach(x=>x.classList.toggle("active",x.dataset.page===page));if(page==="dashboard")render();if(page==="open")renderTrades();if(page==="history")renderHistory();if(page==="reports")report();if(page==="settings")renderPrecisionSamples()}
function bind(){$("performancePrevMonth").onclick=()=>movePerformanceMonth(-1);$("performanceNextMonth").onclick=()=>movePerformanceMonth(1);["performanceChartFrom","performanceChartTo"].forEach(id=>$(id).addEventListener("change",renderPerformanceChart));window.addEventListener("resize",()=>{if($("dashboard").classList.contains("active"))renderPerformanceChart()});document.querySelectorAll(".nav button").forEach(b=>b.onclick=()=>show(b.dataset.page));document.querySelectorAll("#journalSubnav button").forEach(b=>b.onclick=()=>{document.querySelectorAll("#journalSubnav button").forEach(x=>{const active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-selected",String(active))});document.querySelectorAll(".journal-view").forEach(x=>x.classList.toggle("active",x.id===b.dataset.journalTab))});$("refresh").onclick=refresh;$("search").oninput=renderQuotes;bindMarketCategories();$("runMarketDiagnostics").onclick=runMarketDiagnostics;$("new").onclick=()=>{$("tradeForm").classList.remove("hidden");$("tradeList").classList.add("hidden");resetForm()};$("cancel").onclick=()=>{$("tradeForm").classList.add("hidden");$("tradeList").classList.remove("hidden")};["symbol","side","entry","qty","margin","lev","tp","sl","feeIn","feeOut","funding"].forEach(id=>$(id).addEventListener("input",calc));$("usePrice").onclick=()=>{const q=quote($("symbol").value);if(q&&fresh(q)){$("entry").value=q.price;calc()}else $("formMessage").textContent="قیمت زنده تازه در دسترس نیست."};$("calcQty").onclick=()=>{const f=values();if(f.margin>0&&f.lev>0)$("qty").value=f.margin*f.lev;calc()};$("save").onclick=saveTrade;$("back").onclick=()=>show("open");["goals","accountStats"].forEach(prefix=>["From","To"].forEach(suffix=>$(prefix+suffix).addEventListener("change",()=>{if(prefix==="goals")renderGoalRange();else renderStats()})));$("accountInitialBalance").value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";$("accountInitialBalance").onchange=e=>{const value=Number(e.target.value);if(!Number.isFinite(value)||value<0){e.target.value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";return}S.settings.accountInitialBalance=value;persist();renderStats()};$("apply").onclick=report;["daily","weekly","monthly"].forEach(k=>["Target","TargetPct"].forEach(s=>$(k+s).oninput=()=>{S.goals[k+s]=num($(k+s).value);persist();renderGoals(k)}));$("export").onclick=()=>{const b=new Blob([JSON.stringify({version:1,trades:S.trades,settings:S.settings,goals:S.goals,exportedAt:now()},null,2)],{type:"application/json"}),u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="journal-trade-backup.json";a.click();URL.revokeObjectURL(u)};$("import").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const x=JSON.parse(await f.text());if(!Array.isArray(x.trades))throw Error("فایل معتبر نیست");if(!confirm("اطلاعات فعلی با نسخه پشتیبان جایگزین شود؟"))return;S.trades=x.trades;S.settings=Object.assign(S.settings,x.settings||{});S.goals=Object.assign(S.goals,x.goals||{});persist();location.reload()}catch(err){$("backupMsg").textContent="بازیابی ناموفق: "+err.message}};$("settingPrecision").value=String(S.settings.precision);renderPrecisionSamples();const savedInterval=num(S.settings.interval);$("interval").value=Number.isInteger(savedInterval)&&savedInterval>=1&&savedInterval<=3600?String(savedInterval):"";$("interval").onchange=e=>{const raw=e.target.value.trim();if(raw===""){S.settings.interval=null;$("intervalMessage").textContent="مقدار پیش‌فرض ۵ ثانیه فعال شد.";scheduleRefresh();persist();return}const seconds=Number(raw);if(!Number.isInteger(seconds)||seconds<1||seconds>3600){$("intervalMessage").textContent="عدد صحیح بین ۱ تا ۳۶۰۰ وارد کن.";$("interval").value=Number.isInteger(num(S.settings.interval))?String(S.settings.interval):"";return}S.settings.interval=seconds;$("intervalMessage").textContent="قیمت‌ها هر "+seconds+" ثانیه به‌روزرسانی می‌شوند.";scheduleRefresh();persist()};$("settingPrecision").onchange=e=>{const value=Number(e.target.value);if(!Number.isInteger(value)||value<0||value>10)return;S.settings.precision=value;persist();renderPrecisionSamples();render();calc();if(S.selected&&$("detail").classList.contains("active"))detail(S.selected)};}

const lbankChart=createLbankChart({$,norm,esc,fmtValue,lbankRequest});

function init(){load();bind();lbankChart.bind();["daily","weekly","monthly"].forEach(k=>{["Target","Actual"].forEach(s=>$(k+s).value=S.goals[k+s]);renderGoals(k)});$("symbols").innerHTML=[...new Set(S.trades.map(t=>t.symbol))].map(s=>"<option value='"+esc(s)+"'>").join("");render();refresh();scheduleRefresh();setInterval(renderQuotes,1000)}
init();
