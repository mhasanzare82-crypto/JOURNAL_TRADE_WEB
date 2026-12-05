import assert from "node:assert/strict";
import { createPublicMarketProviders } from "./market-providers.js";

const stamp = "2026-12-05T00:00:00.000Z";
const fakeFetch = async url => {
  let payload;
  if (url.includes("data-api.binance.vision")) payload = [{symbol:"BTCUSDT",lastPrice:"100",priceChangePercent:"2.5",quoteVolume:"500",closeTime:1764892800000}];
  else if (url.includes("api.bybit.com")) payload = {retCode:0,result:{list:[{symbol:"BTCUSDT",lastPrice:"101",price24hPcnt:"0.025",turnover24h:"500"}]},time:1764892800000};
  else if (url.includes("www.okx.com")) payload = {code:"0",data:[{instId:"BTC-USDT",last:"102",open24h:"100",volCcy24h:"500",ts:"1764892800000"}]};
  else if (url.includes("api.kraken.com")) payload = {error:[],result:{XXBTZUSD:{c:["103","1"],o:"100",v:["1","10"]}}};
  else if (url.includes("api.exchange.coinbase.com")) payload = {price:"104",volume:"20",time:stamp};
  else if (url.includes("api.coingecko.com")) payload = [{symbol:"btc",name:"Bitcoin",current_price:105,price_change_percentage_24h:2,total_volume:1000,last_updated:stamp}];
  else if (url.includes("api.coinpaprika.com")) payload = [{symbol:"BTC",name:"Bitcoin",quotes:{USD:{price:106,percent_change_24h:3,volume_24h:1000}},last_updated:stamp}];
  else if (url.includes("min-api.cryptocompare.com")) payload = {Response:"Success",Data:[{CoinInfo:{Name:"BTC",FullName:"Bitcoin"},RAW:{USD:{PRICE:107,CHANGEPCT24HOUR:4,VOLUME24HOUR:1000,LASTUPDATE:1764892800}}}]};
  else throw new Error("Unexpected URL: " + url);
  return {ok:true,status:200,json:async()=>payload};
};

const providers=createPublicMarketProviders({fetchImpl:fakeFetch,now:()=>stamp});
const checks=[
  ["Binance",providers.getBinance,"BTCUSDT"],
  ["Bybit",providers.getBybit,"BTCUSDT"],
  ["OKX",providers.getOKX,"BTCUSDT"],
  ["Kraken",providers.getKraken,"BTCUSD"],
  ["Coinbase",providers.getCoinbase,"BTCUSD"],
  ["CoinGecko",providers.getCoinGecko,"BTCUSD"],
  ["CoinPaprika",providers.getCoinPaprika,"BTCUSD"],
  ["CryptoCompare",providers.getCryptoCompare,"BTCUSD"]
];
for(const [name,get,symbol] of checks){
  const quotes=await get({force:true});
  assert.ok(Array.isArray(quotes)&&quotes.length>0,name+" must return at least one quote");
  assert.ok(quotes.some(q=>q.symbol===symbol&&q.price>0),name+" must normalize a positive price for "+symbol);
  assert.ok(quotes.every(q=>q.source===name&&q.status==="Live"),name+" must retain source and status metadata");
}
console.log("PASS: eight public crypto provider adapters normalize independent market prices.");
