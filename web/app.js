import { createLbankChart } from "./modules/lbank-chart.js";
import { createMarketFeed } from "./modules/market-feed.js";
import { createTradeOperations } from "./modules/trade-operations.js";
import { createTradeAnalytics } from "./modules/trade-analytics.js";
import { createAccountPerformance } from "./modules/account-performance.js";
import { createNavigation } from "./modules/navigation.js";
import { createSettingsBackup } from "./modules/settings-backup.js";
import { createMarketPrices } from "./modules/market-prices.js";
import { createPersistence } from "./modules/core.js";
import { createMarketDiagnostics } from "./modules/market-diagnostics.js";
import { num, fmt, esc, norm, now, dir, priceShape, gross, fees, openNet, risk, reward, ratio } from "./modules/core.js";
"use strict";
const KEY="journalTrade.web.v1",S={trades:[],quotes:[],settings:{precision:2,interval:null,marketCategories:{groups:[],assignments:{}}},goals:{dailyTarget:100,dailyTargetPct:0,dailyActual:0,dailyActualPct:0,weeklyTarget:500,weeklyTargetPct:0,weeklyActual:0,weeklyActualPct:0,monthlyTarget:2000,monthlyTargetPct:0,monthlyActual:0,monthlyActualPct:0},selected:null,timer:null,busy:false,lbankSymbols:[],lbankMeta:new Map(),lbankError:"",lbankLastSuccessAt:0,lbankFailures:0};
const $=id=>document.getElementById(id),fmtValue=(v,d=S.settings.precision)=>Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{maximumFractionDigits:Math.max(0,Math.min(10,Number(d)||0))}):"—",fmtAssetValue=(v,symbol)=>{const q=quote(symbol),shape=priceShape(v,q&&q.priceText),rules=S.settings.precisionRules||{},raw=shape&&rules[shape.key],digits=Number(raw);return Number.isInteger(digits)&&digits>=0&&digits<=10&&Number.isFinite(Number(v))?Number(v).toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}):fmtValue(v)};
function quote(symbol){return S.quotes.filter(q=>norm(q.symbol)===norm(symbol)&&q.price>0).sort((a,b)=>(Number(fresh(b))-Number(fresh(a)))||((a.source==="LBank Perpetual"?0:1)-(b.source==="LBank Perpetual"?0:1)))[0]}
function fresh(q){return !!q&&Date.now()-new Date(q.updatedAt).getTime()<=30000}
function ensureMarketCategoryState(){
 const current=S.settings.marketCategories&&typeof S.settings.marketCategories==="object"?S.settings.marketCategories:{};
 const groups=Array.isArray(current.groups)?current.groups:[];
 const validGroups=groups.filter(item=>item&&typeof item.id==="string"&&typeof item.name==="string"&&item.name.trim()).map(item=>({id:item.id,name:item.name.trim(),color:/^#[0-9a-f]{6}$/i.test(item.color||"")?item.color:"#3985ff"}));
 const validIds=new Set(validGroups.map(item=>item.id)),assignments=current.assignments&&typeof current.assignments==="object"&&!Array.isArray(current.assignments)?current.assignments:{},cleanAssignments={};
 Object.entries(assignments).forEach(([symbol,id])=>{const key=norm(symbol);if(key&&validIds.has(id))cleanAssignments[key]=id});
 S.settings.marketCategories={groups:validGroups,assignments:cleanAssignments};
}
const {persist,load}=createPersistence({KEY,S,num,now,ensureMarketCategoryState});
const marketPrices=createMarketPrices({$,S,num,norm,priceShape,quote,esc,fmtAssetValue,fresh,quoteAge,persist,ensureMarketCategoryState});
const {renderQuotes,bindMarketCategories,marketPriceGroups}=marketPrices;
const marketFeed=createMarketFeed({$,S,num,norm,now,persist,render,quote});
const {getLbank,getBiQuote,lbankRequest,refresh,scheduleRefresh,effectiveRefreshMs}=marketFeed;
let show;
const tradeOperations=createTradeOperations({$,S,num,norm,now,dir,quote,fresh,fmtAssetValue,fmtValue,fmt,esc,openNet,gross,fees,risk,reward,ratio,persist,render,show:(...args)=>show(...args)});
const {values,calc,renderTrades,renderHistory,detail,closeTrade,saveTrade,resetForm}=tradeOperations;
const tradeAnalytics=createTradeAnalytics({$,S,num,fmt,fmtValue,esc});
const {report,renderPerformanceCalendar,movePerformanceMonth,performanceTradePercent,renderPerformanceChart}=tradeAnalytics;
const accountPerformance=createAccountPerformance({$,S,num,fmt,fmtValue,openNet,ratio});
const {closedTradesInRange,rangeMessage,renderStats,renderGoals,renderGoalRange}=accountPerformance;
const settingsBackup=createSettingsBackup({$,S,num,esc,now,persist,scheduleRefresh,render,calc,detail,marketPriceGroups,renderStats});
const {renderPrecisionSamples,bindSettingsBackup}=settingsBackup;
const marketDiagnostics=createMarketDiagnostics({$,S,renderQuotes,persist,esc});
const {runMarketDiagnostics}=marketDiagnostics;
const navigation=createNavigation({$,render,renderTrades,renderHistory,report,renderPrecisionSamples});
show=navigation.show;
const {bindNavigation}=navigation;

function quoteAge(q){const stamp=Date.parse(q.receivedAt||q.updatedAt||"");if(!Number.isFinite(stamp))return "نامشخص";const seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));return seconds===0?"همین الان":seconds.toLocaleString("fa-IR")+" ثانیه پیش"}

function render(){renderQuotes();renderPrecisionSamples();renderTrades();renderStats();renderGoalRange();report();renderPerformanceCalendar();renderPerformanceChart()}

function bind(){$("performancePrevMonth").onclick=()=>movePerformanceMonth(-1);$("performanceNextMonth").onclick=()=>movePerformanceMonth(1);["performanceChartFrom","performanceChartTo"].forEach(id=>$(id).addEventListener("change",renderPerformanceChart));window.addEventListener("resize",()=>{if($("dashboard").classList.contains("active"))renderPerformanceChart()});bindNavigation();$("refresh").onclick=refresh;$("search").oninput=renderQuotes;bindMarketCategories();$("runMarketDiagnostics").onclick=runMarketDiagnostics;$("new").onclick=()=>{$("tradeForm").classList.remove("hidden");$("tradeList").classList.add("hidden");resetForm()};$("cancel").onclick=()=>{$("tradeForm").classList.add("hidden");$("tradeList").classList.remove("hidden")};["symbol","side","entry","qty","margin","lev","tp","sl","feeIn","feeOut","funding"].forEach(id=>$(id).addEventListener("input",calc));$("usePrice").onclick=()=>{const q=quote($("symbol").value);if(q&&fresh(q)){$("entry").value=q.price;calc()}else $("formMessage").textContent="قیمت زنده تازه در دسترس نیست."};$("calcQty").onclick=()=>{const f=values();if(f.margin>0&&f.lev>0)$("qty").value=f.margin*f.lev;calc()};$("save").onclick=saveTrade;$("back").onclick=()=>show("open");["goals","accountStats"].forEach(prefix=>["From","To"].forEach(suffix=>$(prefix+suffix).addEventListener("change",()=>{if(prefix==="goals")renderGoalRange();else renderStats()})));$("apply").onclick=report;["daily","weekly","monthly"].forEach(k=>["Target","TargetPct"].forEach(s=>$(k+s).oninput=()=>{S.goals[k+s]=num($(k+s).value);persist();renderGoals(k)}));bindSettingsBackup();;}

const lbankChart=createLbankChart({$,norm,esc,fmtValue,lbankRequest});

function init(){load();bind();lbankChart.bind();["daily","weekly","monthly"].forEach(k=>{["Target","Actual"].forEach(s=>$(k+s).value=S.goals[k+s]);renderGoals(k)});$("symbols").innerHTML=[...new Set(S.trades.map(t=>t.symbol))].map(s=>"<option value='"+esc(s)+"'>").join("");render();refresh();scheduleRefresh();setInterval(renderQuotes,1000)}
init();
