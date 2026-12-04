export function createSettingsBackup(deps) {
 const { $, S, num, esc, now, persist, scheduleRefresh, render, calc, detail, marketPriceGroups, renderStats, numberDisplay } = deps;
 function renderPrecisionSamples(){
 const host=$("precisionSamples");if(!host)return;
 const groups=marketPriceGroups(),rules=S.settings.precisionRules||(S.settings.precisionRules={});
 if(!groups.length){host.innerHTML="<div class='empty'>هنوز قیمت معتبری از بازار دریافت نشده است؛ پس از دریافت قیمت‌ها، تمام گروه‌های واقعی اینجا نمایش داده می‌شوند.</div>";return}
 const options=Array.from({length:11},(_,i)=>"<option value='"+i+"'>"+i.toLocaleString("fa-IR")+" رقم اعشار</option>").join("");
 host.innerHTML=groups.map(group=>{
  const sample=group.assets[0],digits=Number.isInteger(Number(rules[group.key]))?Number(rules[group.key]):S.settings.precision,preview=Number(sample.price).toLocaleString(S.settings.persianDigits?"fa-IR":"en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}),assets=group.assets.map(x=>esc(x.symbol)).join("، ");
  return "<article class='precision-sample' data-precision-group='"+group.key+"'><div class='precision-sample-head'><b>"+group.integerDigits.toLocaleString("fa-IR")+" رقم قبل ممیز · "+group.fractionDigits.toLocaleString("fa-IR")+" رقم بعد ممیز</b><span class='pill'>"+group.assets.length.toLocaleString("fa-IR")+" دارایی</span></div><div class='precision-sample-values'><div><small class='muted'>نمونه قیمت واقعی · "+esc(sample.symbol)+"</small><strong class='num'>"+esc(sample.priceText)+"</strong></div><div><small class='muted'>نمایش با دقت انتخابی</small><strong class='num' data-precision-preview>"+esc(preview)+"</strong></div></div><div class='field'><label>تعداد رقم اعشار برای تمام دارایی‌های این گروه</label><select data-precision-key='"+group.key+"' aria-label='دقت اعشار گروه "+group.key+"'>"+options+"</select></div><div class='precision-assets'>نمادهای این گروه: "+assets+"</div></article>";
 }).join("");
 host.querySelectorAll("select[data-precision-key]").forEach(select=>{
  const key=select.dataset.precisionKey,current=Number.isInteger(Number(rules[key]))?Number(rules[key]):S.settings.precision;select.value=String(current);
  select.onchange=()=>{
   const value=Number(select.value);if(!Number.isInteger(value)||value<0||value>10)return;
   S.settings.precisionRules=S.settings.precisionRules||{};S.settings.precisionRules[key]=value;persist();
   const preview=select.closest(".precision-sample").querySelector("[data-precision-preview]"),sample=groups.find(group=>group.key===key).assets[0];
   if(preview)preview.textContent=Number(sample.price).toLocaleString(S.settings.persianDigits?"fa-IR":"en-US",{minimumFractionDigits:value,maximumFractionDigits:value});
   render();
  };
 });
}
 function bindSettingsBackup() {
  $("accountInitialBalance").value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";
  $("accountInitialBalance").onchange=e=>{const value=num(e.target.value);if(!Number.isFinite(value)||value<0){e.target.value=num(S.settings.accountInitialBalance)>0?String(S.settings.accountInitialBalance):"";return}S.settings.accountInitialBalance=value;persist();renderStats()};
  $("export").onclick=()=>{const b=new Blob([JSON.stringify({version:1,trades:S.trades,settings:S.settings,goals:S.goals,exportedAt:now()},null,2)],{type:"application/json"}),u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download="journal-trade-backup.json";a.click();URL.revokeObjectURL(u)};
  $("import").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const x=JSON.parse(await f.text());if(!Array.isArray(x.trades))throw Error("فایل معتبر نیست");if(!confirm("اطلاعات فعلی با نسخه پشتیبان جایگزین شود؟"))return;S.trades=x.trades;S.settings=Object.assign(S.settings,x.settings||{});S.goals=Object.assign(S.goals,x.goals||{});persist();location.reload()}catch(err){$("backupMsg").textContent="بازیابی ناموفق: "+err.message}};
  $("settingPersianDigits").checked=!!S.settings.persianDigits;
  $("settingPersianDigits").onchange=()=>{
   S.settings.persianDigits=$("settingPersianDigits").checked;
   persist();numberDisplay.refresh();renderPrecisionSamples();render();calc();
   if(S.selected&&$("detail").classList.contains("active"))detail(S.selected);
  };
  $("settingPrecision").value=String(S.settings.precision);
  renderPrecisionSamples();
  const savedInterval=num(S.settings.interval);
  $("interval").value=Number.isInteger(savedInterval)&&savedInterval>=1&&savedInterval<=3600?String(savedInterval):"";
  $("interval").onchange=e=>{const raw=e.target.value.trim();if(raw===""){S.settings.interval=null;$("intervalMessage").textContent="مقدار پیش‌فرض ۵ ثانیه فعال شد.";scheduleRefresh();persist();return}const seconds=num(raw);if(!Number.isInteger(seconds)||seconds<1||seconds>3600){$("intervalMessage").textContent="عدد صحیح بین ۱ تا ۳۶۰۰ وارد کن.";$("interval").value=Number.isInteger(num(S.settings.interval))?String(S.settings.interval):"";return}S.settings.interval=seconds;$("intervalMessage").textContent="قیمت‌ها هر "+seconds+" ثانیه به‌روزرسانی می‌شوند.";scheduleRefresh();persist()};
  $("settingPrecision").onchange=e=>{const value=Number(e.target.value);if(!Number.isInteger(value)||value<0||value>10)return;S.settings.precision=value;persist();renderPrecisionSamples();render();calc();if(S.selected&&$("detail").classList.contains("active"))detail(S.selected)};
 }
 return { renderPrecisionSamples, bindSettingsBackup };
}
