const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("web/index.html", "utf8");
const feed = fs.readFileSync("web/lbank-feed.js", "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
if (scripts.length !== 1) throw new Error("Expected exactly one inline application script.");
new vm.Script(scripts[0][1], { filename: "web/index.html" });
new vm.Script(feed, { filename: "web/lbank-feed.js" });

const all = html + "\n" + feed;
for (const required of [
  'id="dashboard"', 'id="tradeForm"', 'id="history"',
  'id="lbankChart"', 'id="lbankSymbolSearch"', 'id="lbankSymbolResults"',
  'id="lbankChartCanvas"', 'src="./lbank-feed.js"',
  "localStorage", "getLbank", "getBiQuote", "lbankRequest",
  "GOLDUSDT", "item.c", "item.m",
  "https://openapi.lbank.com", "ex-timestamp", "DEFAULT_TIMEOUT_MS = 15000",
  "/api/v3/market/tickers-full", 'category: "linear"',
  "effectiveRefreshMs", "scheduleRefresh",
  "intervalMessage", 'min="1"', 'max="3600"'
]) {
  if (!all.includes(required)) throw new Error("Missing required implementation marker: " + required);
}
if (feed.includes("wss://") || feed.includes("WebSocket") ||
    feed.includes("subscriptionMessagesSent") || feed.includes("chunkPairs")) {
  throw new Error("LBank price feed must use the single REST tickers-full request, not WebSocket.");
}
if (!feed.includes('request(TICKERS_PATH, { category: "linear" }, config)')) {
  throw new Error("LBank must request all linear tickers in one API call.");
}
if (!html.includes("Promise.allSettled([getLbank(),getBiQuote()])")) {
  throw new Error("LBank and BiQuote must refresh independently.");
}
if (html.includes("getBybit") || html.includes("bybit.com") || html.includes("Bybit Perpetual")) {
  throw new Error("Bybit integration must not be added.");
}
if (html.includes("PRICE_REFRESH_MS") || html.includes("setInterval(refresh,5000)")) {
  throw new Error("Fixed refresh interval remains instead of the user setting.");
}
if (!html.includes("scheduleRefresh();persist()")) {
  throw new Error("Changing the refresh interval must persist and reschedule polling.");
}
for (const required of [
  'id="runMarketDiagnostics"', 'id="marketDiagnostics"',
  "runMarketDiagnostics", "نتیجه تست درخواست یک‌جای LBank",
  "resetDiagnostics", "responseTickerCount", "acceptedQuoteCount", "requestsSent", "نمایش قیمت‌های دریافتی در جدول"
]) {
  if (!all.includes(required)) throw new Error("Missing diagnostic feature: " + required);
}
const manifest = JSON.parse(fs.readFileSync("web/lbank-symbols.json", "utf8"));
if (!Array.isArray(manifest.symbols) || manifest.symbols.length <= 2 || !manifest.symbols.includes("GOLDUSDT")) {
  throw new Error("Generated LBank active futures symbol manifest is invalid.");
}
const dashboardStart = html.indexOf('<section id="dashboard"');
const marketStart = html.indexOf('<section id="marketPrices"', dashboardStart);
const dashboardMarkup = html.slice(dashboardStart, marketStart);
if (!dashboardMarkup.includes('class="dashboard-layout"') || !dashboardMarkup.includes('class="panel goals-panel"') || !dashboardMarkup.includes('class="panel trades-summary"')) throw new Error('Dashboard goals and trades panels are not laid out together.');
for (const id of ['sOpen', 'sClosed', 'sReal', 'sFloat']) {
  const escapedId = 'id="' + id + '"';
  if (dashboardMarkup.split(escapedId).length - 1 !== 1) throw new Error('Dashboard trade metric must exist exactly once: ' + id);
}
if (!dashboardMarkup.includes('سود و زیان تحقق‌یافته') || !dashboardMarkup.includes('سود و زیان شناور')) throw new Error('Dashboard is missing realized or floating P/L.');
if (!dashboardMarkup.includes('<h2>آمار حساب</h2>')) throw new Error('Dashboard account summary title is missing.');
if (!dashboardMarkup.includes('class="panel reserve-panel"')) throw new Error('Dashboard reserve panel is missing.');
for (const id of ['sOpenPnl', 'sClosedPnl', 'sTotalPnl']) {
  const escapedId = 'id="' + id + '"';
  if (dashboardMarkup.split(escapedId).length - 1 !== 1) throw new Error('Dashboard account P/L metric must exist exactly once: ' + id);
}
for (const label of ['سود و زیان معاملات باز', 'سود و زیان معاملات بسته', 'سود و زیان کل']) {
  if (!dashboardMarkup.includes(label)) throw new Error('Dashboard account summary is missing: ' + label);
}
if (!html.includes('allRealized+f') || !html.includes('openNet(t)') || !html.includes('num(t.netRealizedPnl)')) {
  throw new Error('Live account balance and P/L summary must include all closed trades and open floating P/L.');
}
for (const id of ['goalsFrom','goalsTo','accountStatsFrom','accountStatsTo','goalsRangeMessage','accountStatsRangeMessage']) {
  if (dashboardMarkup.split('id="' + id + '"').length - 1 !== 1) {
    throw new Error('Independent dashboard date-range control must exist exactly once: ' + id);
  }
}
if (!html.includes('function closedTradesInRange(prefix)') ||
    !html.includes('new Date(t.closedAt)') ||
    !html.includes('day>=from') || !html.includes('day<=to')) {
  throw new Error('Dashboard date filters must include only closed trades within the inclusive selected date range.');
}
if (!html.includes('c=closedTradesInRange("accountStats")') ||
    !html.includes('rows=closedTradesInRange("goals")')) {
  throw new Error('Account statistics and goals must use their own independent date filters.');
}
for (const id of ['dailyActual','weeklyActual','monthlyActual','dailyActualPct','weeklyActualPct','monthlyActualPct']) {
  const marker = 'id="' + id + '"';
  const position = dashboardMarkup.indexOf(marker);
  if (position < 0 || !dashboardMarkup.slice(position, position + 180).includes('readonly')) {
    throw new Error('Goal actuals must be calculated and read-only for the selected date range: ' + id);
  }
}
if (!html.includes('accountCurrentBalance",initial>0?fmt(initial+allRealized+f)') ||
    !html.includes('accountTotalPnl",fmt(r)+" $"')) {
  throw new Error('Current balance must remain live/all-time while account performance metrics use the selected period.');
}
if (!html.includes('.trade-profit-metrics{grid-template-columns:1fr')) {
  throw new Error('Account P/L metrics must stack vertically at full width.');
}

if (!dashboardMarkup.includes('<h3>عملکرد حساب</h3>')) throw new Error('Account performance section is missing.');
const accountMetricIds = [
  'accountInitialBalance', 'accountCurrentBalance', 'accountTotalPnl',
  'accountTotalPnlPct', 'accountGrossProfit', 'accountGrossProfitPct',
  'accountGrossLoss', 'accountGrossLossPct', 'accountTradeCount',
  'accountWinCount', 'accountLossCount', 'accountAvgWin', 'accountAvgLoss',
  'accountAvgWinMarginPct', 'accountAvgLossMarginPct', 'accountAvgRR'
];
for (const id of accountMetricIds) {
  const marker = 'id="' + id + '"';
  if (dashboardMarkup.split(marker).length - 1 !== 1) {
    throw new Error('Account performance metric must exist exactly once: ' + id);
  }
}
for (const label of [
  'بالانس اولیه ($)', 'بالانس فعلی ($)', 'عملکرد بازه دلاری ($)',
  'عملکرد بازه درصدی', 'کل سود ($)', 'کل سود (%)', 'کل ضرر ($)',
  'کل ضرر (%)', 'تعداد معاملات', 'تعداد معاملات سودده',
  'تعداد معاملات ضررده', 'میانگین سود هر معامله ($)',
  'میانگین ضرر هر معامله ($)', 'میانگین سود هر معامله نسبت به مارجین به درصد',
  'میانگین ضرر هر معامله نسبت به مارجین به درصد', 'میانگین آر به آر کل معاملات (R/R)'
]) {
  if (!dashboardMarkup.includes(label)) throw new Error('Account performance label is missing: ' + label);
}
for (const formula of [
  'S.settings.accountInitialBalance', 'allRealized+f',
  'pct=v=>initial>0?fmt(v/initial*100,2)', 'num(t.margin)>0',
  'num(t.netRealizedPnl)/num(t.margin)*100',
  'Math.abs(num(t.netRealizedPnl))/num(t.margin)*100',
  'rrValues=c.map(t=>ratio(t))', 'closedTradesInRange("accountStats")'
]) {
  if (!html.includes(formula)) throw new Error('Account performance calculation is missing: ' + formula);
}
if (!html.includes('accountInitialBalance")].onchange') &&
    !html.includes('accountInitialBalance").onchange')) {
  throw new Error('Initial account balance must be editable and persisted.');
}

if (!html.includes('.dashboard-layout .metric,.dashboard-layout .goal-progress-value,.dashboard-layout .goal-fields input,.dashboard-layout .account-performance-grid input{font-weight:700}')) throw new Error('Dashboard numeric values and goal inputs must be bold.');
if (!html.includes('.dashboard-layout .muted{color:#fff!important}.dashboard-layout .pos{color:var(--g)!important}.dashboard-layout .neg{color:var(--r)!important}')) throw new Error('Dashboard must preserve green positive and red negative values while keeping muted labels white.');
if (!html.includes('.dashboard-layout{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))')) throw new Error('Dashboard must contain three equal desktop panels.');
if (!html.includes('class="panel reserve-panel"')) throw new Error('Dashboard reserved panel is missing.');
if (!dashboardMarkup.includes('<h2>عملکرد</h2>') || dashboardMarkup.includes('<h2>رزرو</h2>')) throw new Error('Reserve panel must be replaced with the performance calendar.');
for (const id of ['performancePrevMonth','performanceNextMonth','performanceMonthTitle','performanceMonthUsd','performanceMonthPct','performanceCalendarGrid']) {
  if (dashboardMarkup.split('id="' + id + '"').length - 1 !== 1) throw new Error('Monthly performance calendar element must exist exactly once: ' + id);
}
for (const required of ['function renderPerformanceCalendar()', 'function movePerformanceMonth(delta)', 'new Date(year,month+1,0).getDate()', 't.status==="بسته"', 't.closedAt', 'performanceCalendarCursor.getMonth()+delta', 'role="grid"']) {
  if (!html.includes(required)) throw new Error('Monthly performance calendar implementation is missing: ' + required);
}
if (!html.includes('$("performanceMonthUsd").textContent=fmt(total)+" $"') || !html.includes('$("performanceMonthPct").textContent=pct===null?"—":fmt(pct,2)+"%"')) throw new Error('Monthly calendar must show dollar and percentage performance.');
if (!html.includes('calendar-day "+sign') || !html.includes('calendar-day .day-pnl')) throw new Error('Calendar days must visually distinguish positive and negative daily performance.');
if (!html.includes('class=num "+(num(t.netRealizedPnl)>0?"pos":num(t.netRealizedPnl)<0?"neg":"")')) throw new Error('Closed trade P/L values must use signed positive/negative colors.');

if (!html.includes('.account-performance-grid{grid-template-columns:1fr;')) throw new Error('Account metrics must stack at full width.');
if (html.includes('id="deploymentTest"')) throw new Error("Temporary deployment test banner must not be visible.");
if (!html.includes('id="status" class="hidden"') || !html.includes('id="refresh" class="ghost">به‌روزرسانی</button>')) {
  throw new Error("Header must show only the manual refresh button, without exchange/source status text.");
}
for (const required of [
  'class="panel goals-panel"', 'class="goal-list"',
  'id="dailyTargetPct"', 'id="dailyActualPct"',
  'id="weeklyTargetPct"', 'id="weeklyActualPct"',
  'id="monthlyTargetPct"', 'id="monthlyActualPct"',
  'aria-valuemin="-1000"', 'aria-valuemax="1000"', 'Math.max(-1000,Math.min(1000,p))', 'goal-progress-value', 'goal-zero',
  'setTimeout(refresh,effectiveRefreshMs())',
  "scheduleRefresh();", "S.busy=false;"
]) {
  if (!html.includes(required)) throw new Error("Missing dashboard or continuous-refresh implementation: " + required);
}
if (html.includes('setInterval(refresh,effectiveRefreshMs())')) {
  throw new Error("Refresh polling must run sequentially after each response, without overlapping intervals.");
}
console.log("PASS: web app syntax, LBank symbol manifest (" + manifest.symbols.length +
  " symbols), direct all-linear-tickers REST feed, chart, BiQuote, journal, and refresh settings.");

const chartSection = dashboardMarkup.slice(dashboardMarkup.indexOf('id="performanceCalendarGrid"'));
if (!chartSection.includes('نمودار سود و زیان')) throw new Error('Performance P/L chart section is missing.');
for (const id of ['performanceChartFrom','performanceChartTo','performanceChartCanvas','performanceChart']) {
  if (dashboardMarkup.split('id="' + id + '"').length - 1 !== 1) throw new Error('Performance chart element must exist exactly once: ' + id);
}
for (const required of ['function performanceTradePercent(t)', 'function renderPerformanceChart()', 'num(t.netRealizedPnl)/margin*100', 'محور افقی: زمان بسته‌شدن معامله', 'محور عمودی: بازده هر معامله نسبت به مارجین', 'id="performanceChart"']) {
  if (!html.includes(required)) throw new Error('Performance chart calculation or axes are missing: ' + required);
}


const tradingCabinNav = [...html.matchAll(/<button data-page="tradingCabin">کابین معاملات<\/button>/g)];
if (tradingCabinNav.length !== 1) throw new Error("Trading cabin navigation tab must exist exactly once.");
const tradingCabinPages = [...html.matchAll(/<section id="tradingCabin" class="page">([\s\S]*?)<\/section>/g)];
if (tradingCabinPages.length !== 1 || !tradingCabinPages[0][1].includes("<h2>کابین معاملات</h2>")) throw new Error("Trading cabin must have one empty placeholder page with its title.");
if (/<(?:input|button|select|textarea)\b/.test(tradingCabinPages[0][1])) throw new Error("Trading cabin placeholder must not include controls yet.");
if (!html.includes('function show(page){document.querySelectorAll(".page")')) throw new Error("Generic page navigation must support the trading cabin tab.");
const mainNav = html.match(/<nav class="nav" id="nav">([\\s\\S]*?)<\\/nav>/);
if (!mainNav) throw new Error("Main navigation is missing.");
if (mainNav[1].includes('data-page="realTrade"') || html.includes('id="realTrade"')) {
  throw new Error("The Real Trade tab and its page must be completely removed.");
}
const cabinPosition = mainNav[1].indexOf('data-page="tradingCabin"');
const settingsPosition = mainNav[1].indexOf('data-page="settings"');
if (cabinPosition < 0 || settingsPosition < 0 || cabinPosition > settingsPosition) {
  throw new Error("Trading Cabin must appear immediately before Settings and Backup.");
}
console.log("PASS: empty Trading Cabin tab and page navigation.");


const settingsStart = html.indexOf('<section id="settings"');
const settingsMarkup = html.slice(settingsStart, html.indexOf('<section id="detail"', settingsStart));
const settingsPanel = settingsMarkup.indexOf('<h2>تنظیمات</h2>');
const supportPanel = settingsMarkup.indexOf('<h2>پشتیبان‌گیری و انتقال</h2>');
if (settingsStart < 0 || settingsPanel < 0 || supportPanel <= settingsPanel) {
  throw new Error("Support/backup panel must be positioned below the settings panel.");
}
for (const required of [
  'class="grid settings-stack"', 'id="settingPrecision"',
  'value="10">۱۰ رقم اعشار', 'function renderPrecisionSamples()',
  'function marketPriceGroups()', 'function priceShape(value,sourceText)',
  'id="precisionSamples"', 'data-precision-key=', 'نمادهای این گروه:',
  'fmtValue=(v,d=S.settings.precision)', 'fmtAssetValue=(v,symbol)',
  'fmtAssetValue(item.price,item.symbol)', 'fmtAssetValue(t.entryPrice,t.symbol)',
  'fmtAssetValue(t.currentPrice,t.symbol)', 'fmtValue(t.quantity)',
  'S.settings.precisionRules[key]=value', 'minimumFractionDigits:digits',
  'priceText', 'S.settings.precision=value;persist();renderPrecisionSamples();render();calc()'
]) {
  if (!html.includes(required)) throw new Error("Dynamic market price precision feature is missing: " + required);
}
if (html.includes('id="sampleGold"') || html.includes('id="sampleBitcoin"') ||
    html.includes('id="sampleForex"') || html.includes('id="sampleQuantity"')) {
  throw new Error("Static hard-coded asset samples must be replaced by all-market price groups.");
}
if (html.includes('id="precision"') || html.includes('fmt(p,num($("precision").value))')) {
  throw new Error("Per-trade precision selector must not override the global display precision.");
}
if (!html.includes('fmt(f)+" $"') || !html.includes('fmt(p,2)+"٪"')) {
  throw new Error("Dollar and percentage values must remain outside the global precision setting.");
}
if (!html.includes('width:min(100%,520px)') || !html.includes('نمونه قیمت واقعی') ||
    !html.includes('نمایش با دقت انتخابی')) {
  throw new Error("Compact settings width and real-price preview are required.");
}
if (!feed.includes('priceText,') || !feed.includes('String(last ? lastRaw : mark ? markRaw : price)')) {
  throw new Error("LBank source decimal scale must be retained for grouping.");
}
console.log("PASS: all-market price-pattern groups, exact per-group decimal precision, raw source scale, dollar/percentage exclusions, and compact settings layout.");

const marketSection = html.slice(html.indexOf('<section id="marketPrices"'), html.indexOf('<section id="open"', html.indexOf('<section id="marketPrices"')));
for (const required of [
  'id="newMarketCategoryName"', 'id="newMarketCategoryColor"',
  'id="addMarketCategory"', 'id="marketCategoryList"',
  'id="marketCategoryFilter"', 'data-market-symbol=',
  'function ensureMarketCategoryState()', 'function renderMarketCategoryManager()',
  'function bindMarketCategories()', 'S.settings.marketCategories',
  'state.assignments[norm(item.symbol)]', 'persist();renderMarketCategoryManager();renderQuotes()',
  'fmtAssetValue(item.price,item.symbol)', 'data-market-category-action=',
  'بدون دسته‌بندی', 'همه نمادها'
]) {
  if (!marketSection.includes(required) && !html.includes(required)) {
    throw new Error("Market symbol categorization feature is missing: " + required);
  }
}
const marketRenderer = html.slice(html.indexOf("function renderQuotes()"), html.indexOf("function closedTradesInRange"));
if (!marketRenderer.includes('rows.map(item=>') || marketRenderer.includes('rows.slice(0,500)')) {
  throw new Error("Market category filtering must retain every matching quote row.");
}
if (!html.includes('ensureMarketCategoryState();S.goals=Object.assign(S.goals,x.goals||{})')) {
  throw new Error("Market category assignments must be normalized and restored when saved app data loads.");
}
if (!html.includes('bindMarketCategories();$("runMarketDiagnostics").onclick=runMarketDiagnostics')) {
  throw new Error("Market category controls must be initialized.");
}
console.log("PASS: persistent custom market categories, per-symbol assignment, category filtering, rename/delete, and full market row rendering.");
