export function createMarketPrices(deps) {
 const { $, S, num, norm, priceShape, esc, fmtAssetValue, fresh, quoteAge, persist, ensureMarketCategoryState, refresh } = deps;
 const sources=[
  {id:"biquote",label:"BiQuote",rows:"biquoteQuotes",body:"biquoteQuotesBody",pane:"biquotePane"},
  {id:"lbank",label:"LBank",rows:"lbankQuotes",body:"lbankQuotesBody",pane:"lbankPane"},
  {id:"cmc",label:"CoinMarketCap",rows:"coinMarketCapQuotes",body:"coinMarketCapQuotesBody",pane:"coinMarketCapPane"},
  {id:"binance",label:"Binance",rows:"binanceQuotes",body:"binanceQuotesBody",pane:"binancePane"},
  {id:"bybit",label:"Bybit",rows:"bybitQuotes",body:"bybitQuotesBody",pane:"bybitPane"},
  {id:"okx",label:"OKX",rows:"okxQuotes",body:"okxQuotesBody",pane:"okxPane"},
  {id:"kraken",label:"Kraken",rows:"krakenQuotes",body:"krakenQuotesBody",pane:"krakenPane"},
  {id:"coinbase",label:"Coinbase",rows:"coinbaseQuotes",body:"coinbaseQuotesBody",pane:"coinbasePane"},
  {id:"coingecko",label:"CoinGecko",rows:"coinGeckoQuotes",body:"coinGeckoQuotesBody",pane:"coinGeckoPane"},
  {id:"coinpaprika",label:"CoinPaprika",rows:"coinPaprikaQuotes",body:"coinPaprikaQuotesBody",pane:"coinPaprikaPane"},
  {id:"cryptocompare",label:"CryptoCompare",rows:"cryptoCompareQuotes",body:"cryptoCompareQuotesBody",pane:"cryptoComparePane"}
 ];
 const sorts=Object.fromEntries(sources.map(source=>[source.id,{key:"symbol",direction:"asc"}]));
 function marketCategoryState(){ensureMarketCategoryState();return S.settings.marketCategories}
 function marketCategoryOptions(symbol){const selected=marketCategoryState().assignments[norm(symbol)]||"";return "<option value=''>بدون دسته‌بندی</option>"+marketCategoryState().groups.map(g=>"<option value='"+esc(g.id)+"'"+(g.id===selected?" selected":"")+">"+esc(g.name)+"</option>").join("")}
 function renderMarketCategoryManager(){
  const state=marketCategoryState(),search=String($("marketCategorySearch").value||"").trim().toLocaleLowerCase(),counts=new Map();
  Object.values(state.assignments).forEach(id=>{if(id)counts.set(id,(counts.get(id)||0)+1)});
  const groups=state.groups.filter(g=>!search||g.name.toLocaleLowerCase().includes(search));
  $("marketCategorySummary").textContent=state.groups.length.toLocaleString("fa-IR")+" دسته · "+Object.keys(state.assignments).length.toLocaleString("fa-IR")+" نماد دسته‌بندی‌شده";
  $("marketCategoryList").innerHTML=groups.map(g=>"<div class='market-category-chip' style='--category-color:"+esc(g.color)+"'><i class='category-dot'></i><span>"+esc(g.name)+"</span><span class='category-count'>"+(counts.get(g.id)||0).toLocaleString("fa-IR")+" نماد</span><button type='button' class='ghost' data-market-category-action='edit' data-market-category-id='"+esc(g.id)+"'>ویرایش</button><button type='button' class='bad' data-market-category-action='delete' data-market-category-id='"+esc(g.id)+"'>حذف</button></div>").join("")||"<div class='empty'>"+(state.groups.length?"دسته‌ای با این نام پیدا نشد.":"هنوز دسته‌ای ایجاد نشده است.")+"</div>";
  const filter=$("marketCategoryFilter"),previous=filter.value;filter.innerHTML="<option value='all'>همه نمادها</option><option value='uncategorized'>بدون دسته‌بندی</option>"+state.groups.map(g=>"<option value='"+esc(g.id)+"'>"+esc(g.name)+"</option>").join("");filter.value=[...filter.options].some(o=>o.value===previous)?previous:"all";
 }
 function renderProviderManager(){
  const host=$("marketProviderManager");if(!host)return;
  const enabled=S.settings.providerEnabled||{};
  host.innerHTML=sources.map(source=>"<label class='market-provider-toggle'><input type='checkbox' data-provider-enabled='"+esc(source.id)+"' "+(enabled[source.id]===false?"":"checked")+"><span>"+esc(source.label)+"</span></label>").join("");
  host.querySelectorAll("[data-provider-enabled]").forEach(input=>input.onchange=()=>{
   S.settings.providerEnabled=S.settings.providerEnabled||{};
   S.settings.providerEnabled[input.dataset.providerEnabled]=input.checked;
   persist();refresh();
  });
 }
 function valueForSort(item,key){if(key==="symbol")return String(item.symbol||"");if(key==="description")return String(item.description||"");if(key==="source")return String(item.source||"");if(key==="price")return Number(item.price);if(key==="change1h")return item.change1hPct==null?null:Number(item.change1hPct);if(key==="change24h")return item.change24hPct==null?null:Number(item.change24hPct);return null}
 function percentCell(v){if(v===null||v===undefined||!Number.isFinite(Number(v)))return "<span class='muted'>—</span>";const n=Number(v),sign=n>0?"+":"";return "<span class='num "+(n>0?"pos":n<0?"neg":"")+"'>"+sign+n.toLocaleString("fa-IR",{maximumFractionDigits:2})+"٪</span>"}
 function renderSource(source){
  const search=String($("search").value||"").trim().toLocaleLowerCase(),needle=norm(search),state=marketCategoryState(),filter=$("marketCategoryFilter").value;
  const rows=(S[source.rows]||[]).filter(item=>{
   const category=state.assignments[norm(item.symbol)]||"";
   return (!search||norm(item.symbol).includes(needle)||String(item.description||"").toLocaleLowerCase().includes(search)||String(item.source||"").toLocaleLowerCase().includes(search))&&(filter==="all"||(filter==="uncategorized"?!category:category===filter));
  });
  const sort=sorts[source.id],direction=sort.direction==="asc"?1:-1;
  rows.sort((a,b)=>{const av=valueForSort(a,sort.key),bv=valueForSort(b,sort.key),am=av===null||av===undefined||Number.isNaN(av),bm=bv===null||bv===undefined||Number.isNaN(bv);if(am!==bm)return am?1:-1;if(am)return String(a.symbol).localeCompare(String(b.symbol));const cmp=typeof av==="number"&&typeof bv==="number"?av-bv:String(av).localeCompare(String(bv),"fa",{numeric:true,sensitivity:"base"});return cmp*direction});
  $(source.body).innerHTML=rows.map(item=>"<tr><td><b>"+esc(item.symbol)+"</b></td><td><select class='market-symbol-category' aria-label='دسته‌بندی "+esc(item.symbol)+"' data-market-symbol='"+esc(item.symbol)+"'>"+marketCategoryOptions(item.symbol)+"</select></td><td>"+percentCell(item.change1hPct)+"</td><td>"+percentCell(item.change24hPct)+"</td><td>"+esc(item.description||item.symbol)+"</td><td>"+esc(item.source)+"</td><td class='num'>"+fmtAssetValue(item.price,item.symbol)+"</td><td>"+esc(item.currency||"USD")+"</td><td><span class='pill "+(fresh(item)&&item.status==="Live"?"live":"stale")+"'>"+esc(item.status||"نامشخص")+"</span></td><td class='small'>"+quoteAge(item)+"</td></tr>").join("")||"<tr><td colspan='10' class='empty'>برای این منبع داده‌ای دریافت نشده یا موردی مطابق جست‌وجو پیدا نشد.</td></tr>";
  $(source.body).querySelectorAll("[data-market-symbol]").forEach(select=>select.onchange=()=>{const symbol=norm(select.dataset.marketSymbol),id=select.value;if(id)state.assignments[symbol]=id;else delete state.assignments[symbol];persist();renderMarketCategoryManager();renderQuotes()});
  $("count-"+source.id).textContent=rows.length.toLocaleString("fa-IR")+" / "+(S[source.rows]||[]).length.toLocaleString("fa-IR");
  $(source.pane).querySelectorAll("[data-market-sort]").forEach(button=>{const active=button.dataset.marketSort===sort.key;button.setAttribute("aria-sort",active?(sort.direction==="asc"?"ascending":"descending"):"none")});
 }
 function renderQuotes(){
  sources.forEach(renderSource);
  const active=sources.find(s=>s.id===S.marketSource)||sources[0];
  sources.forEach(s=>{$(s.pane).classList.toggle("hidden",s.id!==active.id);$("marketSourceTab-"+s.id).classList.toggle("active",s.id===active.id)});
  $("quoteCount").textContent=active.label+" · "+(S[active.rows]||[]).length.toLocaleString("fa-IR")+" دارایی دریافت‌شده";
 }
 function bindMarketCategories(){
  sources.forEach(source=>$(source.pane).querySelector("thead").addEventListener("click",event=>{const button=event.target.closest("[data-market-sort]");if(!button)return;const key=button.dataset.marketSort,sort=sorts[source.id];sorts[source.id]={key,direction:sort.key===key&&sort.direction==="asc"?"desc":"asc"};renderQuotes()}));
  sources.forEach(source=>$("marketSourceTab-"+source.id).onclick=()=>{S.marketSource=source.id;renderQuotes()});
  $("addMarketCategory").onclick=()=>{const name=$("newMarketCategoryName").value.trim(),state=marketCategoryState();if(!name){$("newMarketCategoryName").focus();return}if(state.groups.some(g=>g.name.toLocaleLowerCase()===name.toLocaleLowerCase())){alert("دسته‌ای با این نام از قبل وجود دارد.");return}state.groups.push({id:"market-category-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8),name,color:$("newMarketCategoryColor").value||"#3985ff"});$("newMarketCategoryName").value="";persist();renderMarketCategoryManager();renderQuotes()};
  $("newMarketCategoryName").addEventListener("keydown",e=>{if(e.key==="Enter")$("addMarketCategory").click()});
  $("marketCategorySearch").oninput=renderMarketCategoryManager;$("marketCategoryFilter").onchange=renderQuotes;
  $("marketCategoryList").onclick=event=>{const button=event.target.closest("[data-market-category-action]");if(!button)return;const state=marketCategoryState(),group=state.groups.find(g=>g.id===button.dataset.marketCategoryId);if(!group)return;if(button.dataset.marketCategoryAction==="edit"){const name=prompt("نام جدید دسته‌بندی را وارد کن:",group.name);if(name===null)return;const cleaned=name.trim();if(!cleaned)return;const color=prompt("کد رنگ دسته‌بندی را وارد کن (HEX):",group.color);if(color===null||!/^#[0-9a-f]{6}$/i.test(color.trim()))return;group.name=cleaned;group.color=color.trim()}else{if(!confirm("دسته «"+group.name+"» حذف شود؟"))return;state.groups=state.groups.filter(g=>g.id!==group.id);Object.keys(state.assignments).forEach(k=>{if(state.assignments[k]===group.id)delete state.assignments[k]})}persist();renderMarketCategoryManager();renderQuotes()};
  renderMarketCategoryManager();renderProviderManager();
 }
 function marketPriceGroups(){const groups=new Map();[...sources.filter(source=>S.settings.providerEnabled?.[source.id]!==false).flatMap(source=>S[source.rows]||[])].filter(q=>q&&q.symbol&&num(q.price)>0).forEach(q=>{const shape=priceShape(q.price,q.priceText);if(!shape)return;if(!groups.has(shape.key))groups.set(shape.key,{...shape,assets:[]});groups.get(shape.key).assets.push({symbol:q.symbol,price:q.price,priceText:q.priceText||String(q.price)})});return [...groups.values()].sort((a,b)=>a.integerDigits-b.integerDigits||a.fractionDigits-b.fractionDigits)}
 return {renderQuotes,bindMarketCategories,renderMarketCategoryManager,renderProviderManager,marketPriceGroups};
}
