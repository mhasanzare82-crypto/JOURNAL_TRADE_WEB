export function createTradeAnalytics(deps) {
 const { $, S, num, fmt, fmtValue, esc } = deps;
function report(){const from=$("from").value,to=$("to").value,rows=S.trades.filter(t=>t.status==="بسته"&&(!from||String(t.closedAt).slice(0,10)>=from)&&(!to||String(t.closedAt).slice(0,10)<=to)),sum=rows.reduce((a,t)=>a+num(t.netRealizedPnl),0),wins=rows.filter(t=>num(t.netRealizedPnl)>0),loss=rows.filter(t=>num(t.netRealizedPnl)<0),gw=wins.reduce((a,t)=>a+num(t.netRealizedPnl),0),gl=Math.abs(loss.reduce((a,t)=>a+num(t.netRealizedPnl),0)),items=[["تعداد معاملات",fmtValue(rows.length,0)],["سود خالص",fmt(sum)+" $",sum],["معاملات سودده",fmtValue(wins.length,0)],["معاملات زیان‌ده",fmtValue(loss.length,0)],["درصد برد",rows.length?fmt(wins.length/rows.length*100,2)+"٪":"—"],["Profit Factor",gl?fmtValue(gw/gl):gw?"∞":"—"]];$("reportStats").innerHTML=items.map(x=>"<div class=panel><small class=muted>"+x[0]+"</small><div class=metric "+(x[2]>0?"pos":x[2]<0?"neg":"")+">"+x[1]+"</div></div>").join("");$("reportRows").innerHTML=rows.map(t=>"<tr><td>"+esc(t.symbol)+"</td><td>"+esc(t.side)+"</td><td class=num "+(num(t.netRealizedPnl)>0?"pos":num(t.netRealizedPnl)<0?"neg":"")+">"+fmt(t.netRealizedPnl)+"</td><td>"+new Date(t.closedAt).toLocaleString("fa-IR")+"</td></tr>").join("")||"<tr><td colspan=4 class=empty>در این بازه معامله‌ای نیست.</td></tr>"}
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
  const rootStyle=getComputedStyle(document.documentElement),fontEnglishNumbers=rootStyle.getPropertyValue("--font-english-numbers").trim()||"Arial",fontPersianNumbers=rootStyle.getPropertyValue("--font-persian-numbers").trim()||"Tahoma",fontPersianText=rootStyle.getPropertyValue("--font-persian-text").trim()||"Tahoma";ctx.font="11px "+fontEnglishNumbers;ctx.textAlign="right";ctx.textBaseline="middle";ctx.fillStyle="#91a2ba";ctx.strokeStyle="#263750";ctx.lineWidth=1;
  if(!rows.length){$("performanceChartMessage").textContent="در بازه انتخاب‌شده معامله بسته‌شده‌ای با مارجین معتبر وجود ندارد.";ctx.textAlign="center";ctx.fillText("داده‌ای برای نمایش وجود ندارد",width/2,height/2);return}
  const values=rows.map(x=>x.value),min=Math.min(0,...values),max=Math.max(0,...values),span=max-min||1,extra=span*.12,low=min-extra,high=max+extra;
  const y=v=>pad.top+(high-v)/(high-low)*ch,x=i=>pad.left+(rows.length===1?cw/2:i*cw/(rows.length-1));
  for(let i=0;i<=4;i++){const value=high-(high-low)*i/4,yy=y(value);ctx.beginPath();ctx.moveTo(pad.left,yy);ctx.lineTo(width-pad.right,yy);ctx.stroke();ctx.fillText(value.toFixed(2)+"%",pad.left-8,yy)}
  const zeroY=y(0);ctx.strokeStyle="#91a2ba";ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(pad.left,zeroY);ctx.lineTo(width-pad.right,zeroY);ctx.stroke();ctx.setLineDash([]);
  if(rows.length>1){for(let i=1;i<rows.length;i++){ctx.beginPath();ctx.moveTo(x(i-1),y(rows[i-1].value));ctx.lineTo(x(i),y(rows[i].value));ctx.strokeStyle=rows[i].value>=0?"#16c784":"#ea5b68";ctx.lineWidth=2;ctx.stroke()}}
  rows.forEach((row,i)=>{ctx.beginPath();ctx.arc(x(i),y(row.value),3.5,0,Math.PI*2);ctx.fillStyle=row.value>0?"#16c784":row.value<0?"#ea5b68":"#91a2ba";ctx.fill()});
  ctx.textAlign="center";ctx.textBaseline="top";ctx.fillStyle="#91a2ba";
  const labels=[rows[0],rows[Math.floor((rows.length-1)/2)],rows[rows.length-1]];
  ctx.font="11px "+fontPersianNumbers;labels.forEach((row,i)=>{const xx=rows.length===1?x(0):[x(0),x(Math.floor((rows.length-1)/2)),x(rows.length-1)][i];ctx.fillText(row.date.toLocaleDateString("fa-IR"),xx,height-pad.bottom+12)});
  ctx.save();ctx.font="11px "+fontPersianText;ctx.translate(14,pad.top+ch/2);ctx.rotate(-Math.PI/2);ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#fff";ctx.fillText("درصد سود و زیان",0,0);ctx.restore();
  $("performanceChartMessage").textContent=fmtValue(rows.length,0)+" معامله در بازه انتخاب‌شده · محور افقی: زمان بسته‌شدن معامله · محور عمودی: بازده هر معامله نسبت به مارجین";
 }
 return { report, renderPerformanceCalendar, movePerformanceMonth, performanceTradePercent, renderPerformanceChart };
}
