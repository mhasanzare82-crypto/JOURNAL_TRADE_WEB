import { createLbankChart } from "./modules/lbank-chart.js";
import { createMarketFeed } from "./modules/market-feed.js";
import { createTradeOperations } from "./modules/trade-operations.js";
import { createTradeAnalytics } from "./modules/trade-analytics.js";
import { createAccountPerformance } from "./modules/account-performance.js";
import { createNavigation } from "./modules/navigation.js";
import { createSettingsBackup } from "./modules/settings-backup.js";
import { createMarketPrices } from "./modules/market-prices.js";
import { createPersistence } from "./modules/core.js";
import { num, fmt, esc, norm, now, dir, priceShape, gross, fees, openNet, risk, reward, ratio } from "./modules/core.js";
"use strict";
const KEY="journalTrade.web.v1",S={trades:[],quotes:[],settings:{precision:2,interval:null,marketCategories:{groups:[],assignments:{}}},goals:{dailyTarget:100,dailyTargetPct:0,dailyActual:0,dailyActualPct:0,weeklyTarget:500,weeklyTargetPct:0,weeklyActual:0,weeklyActualPct:0,monthlyTarget:2000,monthlyTargetPct:0,monthlyActual:0,monthlyActualPct:0},selected:null,timer:null,busy:false,lbankSymbols:[],lbankMeta:new Map(),lbankError:"",lbankLastSuccessAt:0,lbankFailures:0};
const $=id=>document.getElementById(id),fmtValue=(v,d=S.settings.precision)=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{maximumFractionDigits:Math.max(0,Math.min(10,Number(d)||0))}):"—",fmtAssetValue=(v,symbol)=>{const q=quote(symbol),shape=priceShape(v,q&&q.priceText),rules=S.settings.precisionRules||{},raw=shape&&rules[shape.key],digits=Number(raw);return Number.isInteger(digits)&&digits>=0&&digits<=10&&Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}):fmtValue(v)};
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
let show;
const tradeOperations=createTradeOperations({$,S,num,norm,now,dir,quote,fresh,fmtAssetValue,fmtValue,fmt,esc,openNet,gross,fees,risk,reward,ratio,persist,render,show:(...args)=>show(...args)});
const {values,calc,renderTrades,renderHistory,detail,closeTrade,saveTrade,resetForm}=tradeOperations;
const tradeAnalytics=createTradeAnalytics({$,S,num,fmt,fmtValue,esc});
const {report,renderPerformanceCalendar,movePerformanceMonth,performanceTradePercent,renderPerformanceChart}=tradeAnalytics;
const accountPerformance=createAccountPerformance({$,S,num,fmt,fmtValue,openNet,ratio});
const {closedTradesInRange,rangeMessage,renderStats,renderGoals,renderGoalRange}=accountPerformance;
const settingsBackup=createSettingsBackup({$,S,num,esc,now,persist,scheduleRefresh,render,calc,detail,marketPriceGroups});
const {renderPrecisionSamples,bindSettingsBackup}=settingsBackup;
const navigation=createNavigation({$,render,renderTrades,renderHistory,report,renderPrecisionSamples});
show=navigation.show;
const {bindNavigation}=navigation;

function quoteAge(q){const stamp=Date.parse(q.receivedAt||q.updatedAt||"");if(!Number.isFinite(stamp))return "نامشخص";const seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));return seconds===0?"همین الان":seconds.toLocaleString("fa-IR")+" ثانیه پیش"}

function render(){renderQuotes();renderPrecisionSamples();renderTrades();renderStats();renderGoalRange();report();renderPerformanceCalendar();renderPerformanceChart()}

function bind(){$("performancePrevMonth").onclick=()=>movePerformanceMonth(-1);$("performanceNextMonth").onclick=()=>movePerformanceMonth(1);["performanceChartFrom","performanceChartTo"].forEach(id=>$(id).addEventListener("change",renderPerformanceChart));window.addEventListener("resize",()=>{if($("dashboard").classList.contains("active"))renderPerformanceChart()});bindNavigation();$("refresh").onclick=refresh;$("search").oninput=renderQuotes;bindMarketCategories();$("runMarketDiagnostics").onclick=runMarketDiagnostics;$("new").onclick=()=>{$("tradeForm").classList.remove("hidden");$("tradeList").classList.add("hidden");resetForm()};$("cancel").onclick=()=>{$("tradeForm").classList.add("hidden");$("tradeList").classList.remove("hidden")};["symbol","side","entry","qty","margin","lev","tp","sl","feeIn","feeOut","funding"].forEach(id=>$(id).addEventListener("input",calc));$("usePrice").onclick=()=>{const q=quote($("symbol").value);if(q&&fresh(q)){$("entry").value=q.price;calc()}else $("formMessage").textContent="قیمت زنده تازه در دسترس نیست."};$("calcQty").onclick=()=>{const f=values();if(f.margin>0&&f.lev>0)$("qty").value=f.margin*f.lev;calc()};$("save").onclick=saveTrade;$("back").onclick=()=>show("open");["goals","accountStats"].forEach(prefix=>["From","To"].forEach(suffix=>$(prefix+suffix).addEventListener("change",()=>{if(prefix==="goals")renderGoalRange();else renderStats()})));$("accountInitialBalance").value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";$("accountInitialBalance").onchange=e=>{const value=Number(e.target.value);if(!Number.isFinite(value)||value<0){e.target.value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";return}S.settings.accountInitialBalance=value;persist();renderStats()};$("apply").onclick=report;["daily","weekly","monthly"].forEach(k=>["Target","TargetPct"].forEach(s=>$(k+s).oninput=()=>{S.goals[k+s]=num($(k+s).value);persist();renderGoals(k)}));bindSettingsBackup();;}

const lbankChart=createLbankChart({$,norm,esc,fmtValue,lbankRequest});

function init(){load();bind();lbankChart.bind();["daily","weekly","monthly"].forEach(k=>{["Target","Actual"].forEach(s=>$(k+s).value=S.goals[k+s]);renderGoals(k)});$("symbols").innerHTML=[...new Set(S.trades.map(t=>t.symbol))].map(s=>"<option value='"+esc(s)+"'>").join("");render();refresh();scheduleRefresh();setInterval(renderQuotes,1000)}
init();
