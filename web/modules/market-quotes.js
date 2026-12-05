export function createMarketQuotes(deps) {
 const { S, norm } = deps;
 function quote(symbol){
  return S.quotes.filter(q=>norm(q.symbol)===norm(symbol)&&q.price>0)
   .sort((a,b)=>(Number(fresh(b))-Number(fresh(a)))||
    ((a.source==="Bybit"?0:a.source==="LBank Perpetual"||a.source==="LBank"?1:a.source==="BiQuote"?2:3)-(b.source==="Bybit"?0:b.source==="LBank Perpetual"||b.source==="LBank"?1:b.source==="BiQuote"?2:3)))[0];
 }
 function fresh(q){return !!q&&Date.now()-new Date(q.updatedAt).getTime()<=30000}
 function quoteAge(q){const stamp=Date.parse(q.receivedAt||q.updatedAt||"");if(!Number.isFinite(stamp))return "نامشخص";const seconds=Math.max(0,Math.floor((Date.now()-stamp)/1000));return seconds===0?"همین الان":seconds.toLocaleString("fa-IR")+" ثانیه پیش"}
 return { quote, fresh, quoteAge };
}
