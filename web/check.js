const fs = require("node:fs");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const html = fs.readFileSync("web/index.html", "utf8");
const feed = fs.readFileSync("web/lbank-feed.js", "utf8");
const moduleFiles = fs.readdirSync("web/modules")
  .filter(name => name.endsWith(".js"))
  .sort()
  .map(name => ({ name, source: fs.readFileSync("web/modules/" + name, "utf8") }));
const app = fs.readFileSync("web/app.js", "utf8");
const styles = fs.readFileSync("web/styles.css", "utf8");
if (!html.includes('<script type="module" src="./app.js"></script>')) {
  throw new Error("Expected the ES module application entry point.");
}
if (!html.includes('<script src="./lbank-feed.js"></script>')) {
  throw new Error("Expected the classic LBank feed script before the module entry point.");
}
for (const file of [{ name: "app.js", source: app }, ...moduleFiles]) {
  const result = spawnSync(process.execPath, ["--check", "--input-type=module"], {
    input: file.source,
    encoding: "utf8"
  });
  if (result.status !== 0) {
    throw new Error("JavaScript syntax error in web/" + file.name + ": " + (result.stderr || result.stdout));
  }
}
new vm.Script(feed, { filename: "web/lbank-feed.js" });

const all = [html, styles, feed, app, ...moduleFiles.map(file => file.source)].join("\n");
for (const required of [
  'id="dashboard"', 'id="tradeForm"', 'id="history"',
  'id="lbankChart"', 'id="lbankSymbolSearch"', 'id="lbankSymbolResults"',
  'id="lbankChartCanvas"', 'src="./lbank-feed.js"',
  "localStorage", "getLbank", "getBiQuote", "getCoinMarketCap", "lbankRequest",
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
if (!all.includes("Promise.allSettled([getLbank(),getBiQuote(),getCoinMarketCapCached()])")) {
  throw new Error("LBank and BiQuote must refresh independently.");
}
for (const required of [
  'const [lbankResult,biquoteResult,cmcResult]=await Promise.allSettled([getLbank(),getBiQuote(),getCoinMarketCapCached()]);',
  'https://pro-api.coinmarketcap.com/public-api/v3/cryptocurrency/listings/latest',
  'percent_change_1h', 'percent_change_24h', 'duplicates.add(symbol)',
  '5*60*1000', 'changeSource:"CoinMarketCap"',
  'replace(/USDT$/,"")'
]) {
 if (!all.includes(required)) throw new Error("CoinMarketCap integration is incomplete: " + required);
}
if (all.includes("getBybit") || all.includes("bybit.com") || all.includes("Bybit Perpetual")) {
  throw new Error("Bybit integration must not be added.");
}
if (all.includes("PRICE_REFRESH_MS") || all.includes("setInterval(refresh,5000)")) {
  throw new Error("Fixed refresh interval remains instead of the user setting.");
}
if (!all.includes("scheduleRefresh();persist()")) {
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
if (!all.includes('allRealized+f') || !all.includes('openNet(t)') || !all.includes('num(t.netRealizedPnl)')) {
  throw new Error('Live account balance and P/L summary must include all closed trades and open floating P/L.');
}
for (const id of ['goalsFrom','goalsTo','accountStatsFrom','accountStatsTo','goalsRangeMessage','accountStatsRangeMessage']) {
  if (dashboardMarkup.split('id="' + id + '"').length - 1 !== 1) {
    throw new Error('Independent dashboard date-range control must exist exactly once: ' + id);
  }
}
if (!all.includes('function closedTradesInRange(prefix)') ||
    !all.includes('new Date(t.closedAt)') ||
    !all.includes('day>=from') || !all.includes('day<=to')) {
  throw new Error('Dashboard date filters must include only closed trades within the inclusive selected date range.');
}
if (!all.includes('c=closedTradesInRange("accountStats")') ||
    !all.includes('rows=closedTradesInRange("goals")')) {
  throw new Error('Account statistics and goals must use their own independent date filters.');
}
for (const id of ['dailyActual','weeklyActual','monthlyActual','dailyActualPct','weeklyActualPct','monthlyActualPct']) {
  const marker = 'id="' + id + '"';
  const position = dashboardMarkup.indexOf(marker);
  if (position < 0 || !dashboardMarkup.slice(position, position + 180).includes('readonly')) {
    throw new Error('Goal actuals must be calculated and read-only for the selected date range: ' + id);
  }
}
if (!all.includes('accountCurrentBalance",initial>0?fmt(initial+allRealized+f)') ||
    !all.includes('accountTotalPnl",fmt(r)+" $"')) {
  throw new Error('Current balance must remain live/all-time while account performance metrics use the selected period.');
}
if (!all.includes('.trade-profit-metrics{grid-template-columns:1fr')) {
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
  if (!all.includes(formula)) throw new Error('Account performance calculation is missing: ' + formula);
}
if (!all.includes('accountInitialBalance")].onchange') &&
    !all.includes('accountInitialBalance").onchange')) {
  throw new Error('Initial account balance must be editable and persisted.');
}

if (!all.includes('.dashboard-layout .metric,.dashboard-layout .goal-progress-value,.dashboard-layout .goal-fields input,.dashboard-layout .account-performance-grid input{font-weight:700}')) throw new Error('Dashboard numeric values and goal inputs must be bold.');
if (!all.includes('.dashboard-layout .muted{color:#fff!important}.dashboard-layout .pos{color:var(--g)!important}.dashboard-layout .neg{color:var(--r)!important}')) throw new Error('Dashboard must preserve green positive and red negative values while keeping muted labels white.');
if (!all.includes('.dashboard-layout{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))')) throw new Error('Dashboard must contain three equal desktop panels.');
if (!all.includes('class="panel reserve-panel"')) throw new Error('Dashboard reserved panel is missing.');
if (!dashboardMarkup.includes('<h2>عملکرد</h2>') || dashboardMarkup.includes('<h2>رزرو</h2>')) throw new Error('Reserve panel must be replaced with the performance calendar.');
for (const id of ['performancePrevMonth','performanceNextMonth','performanceMonthTitle','performanceMonthUsd','performanceMonthPct','performanceCalendarGrid']) {
  if (dashboardMarkup.split('id="' + id + '"').length - 1 !== 1) throw new Error('Monthly performance calendar element must exist exactly once: ' + id);
}
for (const required of ['function renderPerformanceCalendar()', 'function movePerformanceMonth(delta)', 'new Date(year,month+1,0).getDate()', 't.status==="بسته"', 't.closedAt', 'performanceCalendarCursor.getMonth()+delta', 'role="grid"']) {
  if (!all.includes(required)) throw new Error('Monthly performance calendar implementation is missing: ' + required);
}
if (!all.includes('$("performanceMonthUsd").textContent=fmt(total)+" $"') || !all.includes('$("performanceMonthPct").textContent=pct===null?"—":fmt(pct,2)+"%"')) throw new Error('Monthly calendar must show dollar and percentage performance.');
if (!all.includes('calendar-day "+sign') || !all.includes('calendar-day .day-pnl')) throw new Error('Calendar days must visually distinguish positive and negative daily performance.');
if (!all.includes('class=num "+(num(t.netRealizedPnl)>0?"pos":num(t.netRealizedPnl)<0?"neg":"")')) throw new Error('Closed trade P/L values must use signed positive/negative colors.');

if (!all.includes('.account-performance-grid{grid-template-columns:1fr;')) throw new Error('Account metrics must stack at full width.');
if (all.includes('id="deploymentTest"')) throw new Error("Temporary deployment test banner must not be visible.");
if (!all.includes('id="status" class="hidden"') || !all.includes('id="refresh" class="ghost">به‌روزرسانی</button>')) {
  throw new Error("Header must show only the manual refresh button, without exchange/source status text.");
}
for (const required of [
  'class="panel goals-panel"', 'class="goal-list"',
  'id="dailyTargetPct"', 'id="dailyActualPct"',
  'id="weeklyTargetPct"', 'id="weeklyActualPct"',
  'id="monthlyTargetPct"', 'id="monthlyActualPct"',
  'id="dailyDollarGoalBar"', 'id="dailyPercentGoalBar"', 'id="dailyDollarActualBar"', 'id="dailyPercentActualBar"',
  'id="weeklyDollarGoalBar"', 'id="weeklyPercentGoalBar"', 'id="weeklyDollarActualBar"', 'id="weeklyPercentActualBar"',
  'id="monthlyDollarGoalBar"', 'id="monthlyPercentGoalBar"', 'id="monthlyDollarActualBar"', 'id="monthlyPercentActualBar"',
  'class="goal-field-progress"', 'role="progressbar"', 'function setGoalProgress(id,actual,target)', 'setGoalProgress(k+"DollarGoalBar"', 'setGoalProgress(k+"PercentActualBar"',
  'setTimeout(refresh,effectiveRefreshMs())',
  "scheduleRefresh();", "S.busy=false;"
]) {
  if (!all.includes(required)) throw new Error("Missing dashboard or continuous-refresh implementation: " + required);
}
if (all.includes('setInterval(refresh,effectiveRefreshMs())')) {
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
  if (!all.includes(required)) throw new Error('Performance chart calculation or axes are missing: ' + required);
}


const tradingCabinNav = [...html.matchAll(/<button data-page="tradingCabin">کابین معاملات<\/button>/g)];
if (tradingCabinNav.length !== 1) throw new Error("Trading cabin navigation tab must exist exactly once.");
const tradingCabinPages = [...html.matchAll(/<section id="tradingCabin" class="page">([\s\S]*?)<\/section>/g)];
if (tradingCabinPages.length !== 1 || !tradingCabinPages[0][1].includes("<h2>کابین معاملات</h2>")) throw new Error("Trading cabin must have one empty placeholder page with its title.");
if (/<(?:input|button|select|textarea)\b/.test(tradingCabinPages[0][1])) throw new Error("Trading cabin placeholder must not include controls yet.");
if (!all.includes('function show(page){document.querySelectorAll(".page")')) throw new Error("Generic page navigation must support the trading cabin tab.");
const mainNav = html.match(/<nav class="nav" id="nav">([\s\S]*?)<\/nav>/);
if (!mainNav) throw new Error("Main navigation is missing.");
if (mainNav[1].includes('data-page="realTrade"') || all.includes('id="realTrade"')) {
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
  if (!all.includes(required)) throw new Error("Dynamic market price precision feature is missing: " + required);
}
if (all.includes('id="sampleGold"') || all.includes('id="sampleBitcoin"') ||
    all.includes('id="sampleForex"') || all.includes('id="sampleQuantity"')) {
  throw new Error("Static hard-coded asset samples must be replaced by all-market price groups.");
}
if (all.includes('id="precision"') || all.includes('fmt(p,num($("precision").value))')) {
  throw new Error("Per-trade precision selector must not override the global display precision.");
}
if (!all.includes('fmt(f)+" $"') || !all.includes('fmt(actualPct,2)') || !all.includes('id="dailyActualPct"') || !all.includes('id="monthlyActualPct"')) {
  throw new Error("Dollar and percentage values must remain outside the global precision setting.");
}
if (!all.includes('width:min(100%,520px)') || !all.includes('نمونه قیمت واقعی') ||
    !all.includes('نمایش با دقت انتخابی')) {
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
  'export function ensureMarketCategoryState(S,norm)', 'function renderMarketCategoryManager()',
  'function bindMarketCategories()', 'S.settings.marketCategories',
  'state.assignments[norm(item.symbol)]', 'persist();renderMarketCategoryManager();renderQuotes()',
  'fmtAssetValue(item.price,item.symbol)', 'data-market-category-action=',
  'بدون دسته‌بندی', 'همه نمادها'
]) {
  if (!marketSection.includes(required) && !all.includes(required)) {
    throw new Error("Market symbol categorization feature is missing: " + required);
  }
}
const marketRenderer = moduleFiles.find(file => file.name === "market-prices.js")?.source || "";
if (!marketRenderer.includes('function valueForSort(item,key)') || !marketRenderer.includes('change1hPct') || !marketRenderer.includes('change24hPct')) throw new Error('Market sorting must read the available CMC percentage fields.');
for (const marker of ['data-market-sort="symbol"','data-market-sort="change1h"','data-market-sort="change24h"','data-market-sort="description"','data-market-sort="source"','data-market-sort="price"','change1hPct','change24hPct','CoinMarketCap','/public-api/v3/cryptocurrency/listings/latest','limit=5000','5*60*1000']) {
  if (!all.includes(marker)) throw new Error("CoinMarketCap percentage/sorting feature is missing: " + marker);
}
if (all.includes('data-market-sort="change4h"') || all.includes('fourHourReference') || all.includes('market-sort.*change4h')) {
  throw new Error("Four-hour market change must remain excluded from the design.");
}

if (!marketRenderer.includes('sortedRows.map(item=>') || marketRenderer.includes('rows.slice(0,500)')) {
  throw new Error("Market category filtering must retain every matching quote row.");
}
if (!/ensureMarketCategoryState\(\);\s*S\.goals=Object\.assign\(S\.goals,x\.goals\|\|\{\}\)/.test(all)) {
  throw new Error("Market category assignments must be normalized and restored when saved app data loads.");
}
if (!all.includes('bindMarketCategories();$("runMarketDiagnostics").onclick=runMarketDiagnostics')) {
  throw new Error("Market category controls must be initialized.");
}
if (marketSection.includes('data-market-sort="change4h"') || !marketSection.includes('data-market-sort="change1h"') || !marketSection.includes('data-market-sort="change24h"')) {
  throw new Error("Market table must expose only the 1-hour and 24-hour percentage columns.");
}
if (!marketSection.includes("منبع تغییرات / قیمت") || !marketRenderer.includes('changeSource:"CoinMarketCap"') && !all.includes('changeSource:"CoinMarketCap"')) {
  throw new Error("CoinMarketCap change source must be explicit in market table data.");
}
if (!all.includes('const [lbankResult,biquoteResult,cmcResult]=await Promise.allSettled([getLbank(),getBiQuote(),getCoinMarketCapCached()]);')) {
  throw new Error("CoinMarketCap mapping must wait for the refreshed LBank symbol list.");
}
console.log("PASS: persistent custom market categories, per-symbol assignment, category filtering, rename/delete, and full market row rendering.");
