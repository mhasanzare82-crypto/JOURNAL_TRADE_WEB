# واسط امن دریافت قیمت LBank

این Worker درخواست‌های برنامه وب را به API رسمی LBank منتقل می‌کند تا مرورگر مستقیماً با دامنه LBank ارتباط نگیرد و محدودیت CORS برطرف شود.

## ویژگی‌ها
- فقط سه مسیر موردنیاز برنامه مجاز هستند: tickers-full، symbols و kline.
- فقط POST و OPTIONS پذیرفته می‌شود.
- Origin فقط از دامنه GitHub Pages پروژه پذیرفته می‌شود.
- هدر ex-timestamp در سمت سرور ساخته می‌شود.
- هیچ کلید API یا اطلاعات محرمانه‌ای در مرورگر قرار نمی‌گیرد.
- این واسط فقط داده عمومی بازار را می‌خواند و امکان معامله یا برداشت ندارد.

## استقرار
1. وارد داشبورد Cloudflare شوید: https://dash.cloudflare.com/
2. Workers & Pages را باز کنید و Create application سپس Create Worker را بزنید.
3. نام Worker را journal-trade-lbank-proxy بگذارید.
4. محتوای فایل src/index.js را در ویرایشگر Worker جایگزین کنید و Deploy را بزنید.
5. آدرس عمومی Worker را کپی کنید؛ معمولاً به شکل https://journal-trade-lbank-proxy.<حساب>.workers.dev است.
6. در برنامه Journal Trade، بخش تنظیمات را باز کنید و آدرس Worker را در فیلد «آدرس واسط LBank» وارد و ذخیره کنید.

## آزمون
در مرورگر، با POST و بدنه {"category":"linear"} به آدرس Worker + /api/v3/market/tickers-full درخواست بفرستید. پاسخ موفق باید JSON با code برابر 200 داشته باشد. برای OPTIONS نیز باید Access-Control-Allow-Origin و Access-Control-Allow-Methods برگردد.

## نکته دامنه
اگر آدرس GitHub Pages پروژه تغییر کرد، مقدار Origin مجاز در ALLOWED_ORIGINS در src/index.js باید به‌روزرسانی شود.