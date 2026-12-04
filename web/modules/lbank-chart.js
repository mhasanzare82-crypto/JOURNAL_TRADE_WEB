export function createLbankChart(deps) {
 const { $, norm, esc, fmtValue, lbankRequest } = deps;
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
  $("lbankChartStatus").textContent=fmtValue(lbankSymbols.length,0)+" نماد فعال از LBank دریافت شد.";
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
 ctx.font="11px "+(getComputedStyle(document.documentElement).getPropertyValue("--font-english-numbers").trim()||"Arial")+";ctx.strokeStyle="#263750";ctx.fillStyle="#91a2ba";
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
  $("lbankChartStatus").textContent=fmtValue(rows.length,0)+" کندل از API رسمی LBank · بازه "+interval+" · "+new Date().toLocaleTimeString("fa-IR");
 }catch(error){
  $("lbankChartStatus").textContent="دریافت نمودار ناموفق بود: "+(error.message||error);
  $("lbankChartCanvas").innerHTML="<div class='empty'>نمودار دریافت نشد. خطای بالا را بررسی کن.</div>";
 }finally{lbankChartLoading=false}
}
function lbankSelectSymbol(symbol){lbankSelected=symbol;lbankRenderSymbols();lbankLoadChart()}
function bind(){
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
 return { bind };
}
