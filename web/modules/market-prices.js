export function createMarketPrices(deps) {
 const { $, S, num, norm, priceShape, quote, esc, fmtAssetValue, fresh, quoteAge, persist, ensureMarketCategoryState, lbankRequest } = deps;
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
 let sortState={key:"symbol",direction:"asc"};
 function numeric(value){if(value===null||value===undefined||value==="")return null;const n=Number(value);return Number.isFinite(n)?n:null}
 function percentCell(value){
  const n=numeric(value);if(n===null)return "<span class='muted'>—</span>";
  const sign=n>0?"+":"",color=n>0?"pos":n<0?"neg":"";
  return "<span class='num "+color+"'>"+sign+n.toLocaleString("fa-IR",{maximumFractionDigits:2})+"٪</span>";
 }
 function renderSortHeaders(){
  $("quotes").closest("table").querySelectorAll("[data-market-sort]").forEach(button=>{
   const active=button.dataset.marketSort===sortState.key;
   button.setAttribute("aria-sort",active?(sortState.direction==="asc"?"ascending":"descending"):"none");
   button.textContent=button.textContent.replace(/ [↑↓↕]$/,"")+(active?(sortState.direction==="asc"?" ↑":" ↓"):" ↕");
  });
 }
 function valueForSort(item,key){
  if(key==="symbol")return String(item.symbol||"");
  if(key==="description")return String(item.description||"");
  if(key==="source")return String(item.changeSource?item.changeSource+" / ":"")+String(item.source||"");
  if(key==="price")return numeric(item.price);
  if(key==="change1h")return String(item.source||"").toLowerCase().includes("lbank")?numeric(item.change1hPct):null;
  if(key==="change24h")return String(item.source||"").toLowerCase().includes("lbank")?numeric(item.change24hPct):null;
  return null;
 }
 function sortRows(rows){
  const direction=sortState.direction==="asc"?1:-1;
  return rows.sort((a,b)=>{
   const av=valueForSort(a,sortState.key),bv=valueForSort(b,sortState.key);
   const aMissing=av===null||av===undefined||av==="",bMissing=bv===null||bv===undefined||bv==="";
   if(aMissing!==bMissing)return aMissing?1:-1;
   if(aMissing)return String(a.symbol).localeCompare(String(b.symbol))*1;
   const comparison=typeof av==="number"&&typeof bv==="number"?av-bv:String(av).localeCompare(String(bv),"fa",{numeric:true,sensitivity:"base"});
   return comparison*direction;
  });
 }
 function renderQuotes(){
  const query=norm($("search").value),queryText=String($("search").value||"").trim().toLocaleLowerCase(),state=marketCategoryState(),filter=$("marketCategoryFilter").value;
  const rows=S.quotes.filter(item=>{
   const matchesSearch=!queryText||norm(item.symbol).includes(query)||norm(item.description).includes(query)||norm(item.source).includes(query)||String(item.description||"").toLocaleLowerCase().includes(queryText)||String(item.source||"").toLocaleLowerCase().includes(queryText);
   const categoryId=state.assignments[norm(item.symbol)]||"";
   const matchesCategory=filter==="all"||(filter==="uncategorized"?!categoryId:categoryId===filter);
   return matchesSearch&&matchesCategory;
  });
  const sortedRows=sortRows(rows);
  $("quotes").innerHTML=sortedRows.map(item=>{
   const isLbank=String(item.source||"").toLowerCase().includes("lbank");
   const oneHour=isLbank?numeric(item.change1hPct):null,dayChange=isLbank?numeric(item.change24hPct):null;
   const sourceLabel=isLbank&&item.changeSource?esc(item.changeSource)+" / "+esc(item.source):esc(item.source);
   return "<tr><td><b>"+esc(item.symbol)+"</b></td><td><select class='market-symbol-category' aria-label='دسته‌بندی "+esc(item.symbol)+"' data-market-symbol='"+esc(item.symbol)+"'>"+marketCategoryOptions(item.symbol)+"</select></td><td>"+percentCell(oneHour)+"</td><td>"+percentCell(dayChange)+"</td><td>"+esc(item.description)+"</td><td>"+sourceLabel+"</td><td class=num>"+fmtAssetValue(item.price,item.symbol)+"</td><td>"+esc(item.currency)+"</td><td><span class='pill "+(fresh(item)&&item.status==="Live"?"live":"stale")+"'>"+esc(item.status)+"</span></td><td class=small>"+quoteAge(item)+"</td></tr>";
  }).join("")||"<tr><td colspan=10 class=empty>موردی پیدا نشد</td></tr>";
  $("quotes").querySelectorAll("[data-market-symbol]").forEach(select=>select.onchange=()=>{
   const symbol=norm(select.dataset.marketSymbol),categoryId=select.value;
   if(categoryId)state.assignments[symbol]=categoryId;else delete state.assignments[symbol];
   persist();renderMarketCategoryManager();renderQuotes();
  });
  renderSortHeaders();
  $("quoteCount").textContent="نمایش "+rows.length.toLocaleString("fa-IR")+" ردیف قیمت · "+new Set(rows.map(item=>norm(item.symbol))).size.toLocaleString("fa-IR")+" نماد یکتا";
 }

 function bindMarketCategories(){
  $("quotes").closest("table").querySelector("thead").addEventListener("click",event=>{const button=event.target.closest("[data-market-sort]");if(!button)return;const key=button.dataset.marketSort;sortState={key,direction:sortState.key===key&&sortState.direction==="asc"?"desc":"asc"};renderQuotes()});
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
 return { renderQuotes, bindMarketCategories, renderMarketCategoryManager, marketPriceGroups };
}
