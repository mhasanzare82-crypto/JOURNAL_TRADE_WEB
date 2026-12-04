import assert from "node:assert/strict";
import { buildKlineWindows, normalizeKlineRows } from "./modules/lbank-history.js";

const minute = 60_000;
const start = Date.UTC(2026, 0, 1, 0, 0);
const end = start + 2504 * minute;
const windows = buildKlineWindows(start, end);
assert.equal(windows.length, 3);
assert.equal(windows[0].limit, 1000);
assert.equal(windows[1].limit, 1000);
assert.equal(windows[2].limit, 505);
for (let index = 0; index < windows.length; index += 1) {
  const item = windows[index];
  assert.ok(item.limit >= 1 && item.limit <= 1000);
  assert.equal(item.endTime - item.startTime, (item.limit - 1) * minute);
  if (index > 0) assert.equal(item.startTime, windows[index - 1].endTime + minute);
}
assert.equal(windows[0].startTime, start);
assert.equal(windows.at(-1).endTime, end);
assert.throws(() => buildKlineWindows(end, start), /محدوده زمانی معتبر نیست/);

const parsed = normalizeKlineRows({
  code: 200,
  data: { list: [
    { timestamp: "1700000060000", open: "2000.1", high: "2001", low: "1999", close: "2000.5", qty: "12.4", amount: "24806" },
    { timestamp: "1700000000000", open: "1999", high: "2000", low: "1998", close: "2000.1", qty: "8", amount: "16000" },
    { timestamp: "bad", open: "1", high: "1", low: "1", close: "1" }
  ] }
});
assert.equal(parsed.length, 2);
assert.equal(parsed[0].timestamp, 1700000000000);
assert.equal(parsed[0].open, "1999");
assert.equal(parsed[1].qty, "12.4");
console.log("PASS: LBank history parses OHLCV rows and paginates contiguous one-minute windows without exceeding 1000 candles.");
