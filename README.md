# Journal Trade — Web

نسخه وب برنامه Journal Trade که از مخزن اصلی منتقل شده است.

## محتویات
- برنامه کامل وب در `web/index.html`
- بررسی نحوی جاوااسکریپت و قابلیت‌های ضروری در `web/check.js`
- انتشار خودکار با GitHub Actions و GitHub Pages

## اجرا
فایل `web/index.html` را از طریق یک وب‌سرور استاتیک باز کنید.

## انتشار
پس از ادغام در شاخه `main)، گردش‌کار **Build and Deploy Web App** برنامه را روی GitHub Pages منتشر می‌کند.

## نگهداری داده‌ها
معاملات و تنظیمات در `localStorage` همان مرورگر ذخیره می‌شوند. برای انتقال داده‌ها بین مرورگرها یا دستگاه‌ها، از قابلیت پشتیبان‌گیری داخل برنامه استفاده کنید.

## نسخه ویندوز

ساخت نسخه دسکتاپ در شاخه مستقل `feature/electron-windows-desktop` توسعه داده می‌شود.

- پوسته دسکتاپ: Electron
- ذخیره معاملات و تنظیمات: SQLite محلی
- دریافت قیمت آنلاین: ارتباط مستقیم و محدودشده با APIهای عمومی LBank و BiQuote
- خروجی‌ها: نصب‌کننده NSIS و نسخه Portable

برای جزئیات معماری و مرزهای امنیتی، فایل `docs/windows-architecture.md` را ببینید.

### اجرای توسعه

```bash
npm install
npm run prepare:web
npm run start
```

### ساخت ویندوز

```bash
npm run build:win
```

خروجی‌ها در پوشه `dist/` قرار می‌گیرند. در GitHub نیز گردش‌کار **Build Journal Trade for Windows** همین دو خروجی را به‌صورت Artifact منتشر می‌کند.
