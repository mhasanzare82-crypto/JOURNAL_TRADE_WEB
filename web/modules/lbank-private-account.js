export function createLbankPrivateAccount({ $ }) {
  const bridge = window.lbankPrivate;
  let activeAccountId = null;
  let accounts = [];

  function status(message, isError = false) {
    const node = $("lbankPrivateTestResult");
    if (!node) return;
    node.textContent = message;
    node.style.borderColor = isError ? "var(--r)" : "var(--line)";
  }

  function renderAccounts() {
    const root = $("lbankAccountList");
    if (!root) return;
    root.replaceChildren();
    if (!accounts.length) {
      root.textContent = "هنوز حسابی ذخیره نشده است.";
      root.className = "empty";
      return;
    }
    root.className = "grid";
    accounts.forEach(account => {
      const row = document.createElement("div");
      row.className = "item";
      const heading = document.createElement("div");
      heading.className = "row";
      const title = document.createElement("strong");
      title.textContent = account.name;
      const badge = document.createElement("span");
      badge.className = "pill";
      badge.textContent = account.active ? "حساب فعال" : "ذخیره‌شده";
      heading.append(title, badge);
      const hint = document.createElement("small");
      hint.textContent = "API Key: " + account.apiKeyHint + " · HmacSHA256";
      const actions = document.createElement("div");
      actions.className = "actions";
      actions.style.marginTop = "8px";
      const activate = document.createElement("button");
      activate.type = "button";
      activate.textContent = account.active ? "انتخاب‌شده" : "فعال‌کردن";
      activate.disabled = account.active;
      activate.onclick = async () => {
        try {
          const result = await bridge.setActiveAccount(account.id);
          activeAccountId = result.activeAccountId;
          accounts = result.accounts;
          renderAccounts();
          status("حساب فعال تغییر کرد. برای بررسی اتصال، دکمه تست را بزنید.");
        } catch (error) { status(error.message || String(error), true); }
      };
      const test = document.createElement("button");
      test.type = "button";
      test.className = "primary";
      test.textContent = "تست اتصال";
      test.onclick = () => testAccount(account.id);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "bad";
      remove.textContent = "حذف";
      remove.onclick = async () => {
        if (!window.confirm("حساب " + account.name + " از مخزن رمزگذاری‌شده حذف شود؟")) return;
        try {
          const result = await bridge.deleteAccount(account.id);
          activeAccountId = result.activeAccountId;
          accounts = result.accounts;
          renderAccounts();
          status("حساب حذف شد.");
        } catch (error) { status(error.message || String(error), true); }
      };
      actions.append(activate, test, remove);
      row.append(heading, hint, actions);
      root.append(row);
    });
  }

  async function refreshAccounts() {
    if (!bridge) return;
    const result = await bridge.listAccounts();
    if (!result.encryptionAvailable) {
      $("lbankPrivateEnvironment").textContent = "رمزنگاری امن سیستم‌عامل در دسترس نیست؛ ذخیره کلیدها غیرفعال است.";
      $("lbankSaveAccount").disabled = true;
      $("lbankNetworkTest").disabled = true;
      return;
    }
    activeAccountId = result.activeAccountId;
    accounts = result.accounts;
    $("lbankPrivateEnvironment").textContent = "نسخه ویندوز شناسایی شد؛ مخزن امن ویندوز آماده است. کلیدها از رابط کاربری قابل بازیابی نیستند.";
    renderAccounts();
  }

  function renderDiagnostics(result) {
    const root = $("lbankDiagnosticReport");
    if (!root) return;
    root.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = result.success ? "گزارش آزمایش: موفق" : "گزارش آزمایش: ناموفق";
    root.append(heading);
    const host = document.createElement("p");
    host.className = "muted small";
    host.textContent = "سرور بررسی‌شده: " + (result.host || "هر دو دامنه LBank") + " · دسته خطا: " + (result.category || "بدون خطا");
    root.append(host);
    const list = document.createElement("ol");
    list.className = "diagnostic-steps";
    (result.diagnostics || []).forEach(item => {
      const row = document.createElement("li");
      row.className = item.status === "pass" ? "diagnostic-pass" : "diagnostic-fail";
      const title = document.createElement("strong");
      title.textContent = item.step + " — " + (item.status === "pass" ? "موفق" : "ناموفق");
      const detail = document.createElement("p");
      detail.textContent = item.detail || "";
      row.append(title, detail);
      const metadata = [];
      if (item.code) metadata.push("کد خطا: " + item.code);
      if (item.httpStatus) metadata.push("HTTP: " + item.httpStatus);
      if (item.apiCode !== null && item.apiCode !== undefined) metadata.push("کد LBank: " + item.apiCode);
      if (item.durationMs !== undefined) metadata.push("زمان: " + item.durationMs + " ms");
      if (item.addresses && item.addresses.length) metadata.push("IP: " + item.addresses.join(", "));
      if (item.remoteAddress) metadata.push("IP مقصد TLS: " + item.remoteAddress);
      if (metadata.length) {
        const meta = document.createElement("small");
        meta.className = "muted";
        meta.textContent = metadata.join(" · ");
        row.append(meta);
      }
      list.append(row);
    });
    root.append(list);
    const summary = document.createElement("p");
    summary.textContent = result.success
      ? "اتصال خواندن خصوصی تأیید شد. این آزمایش هیچ سفارشی ثبت نمی‌کند؛ مجوز معامله جداگانه قابل اثبات نیست."
      : "نتیجه: " + (result.summary || "خطای نامشخص");
    root.append(summary);
  }

  async function testNetwork() {
    status("آزمایش شبکه بدون نیاز به API Key یا Secret Key در حال اجراست…");
    const report = $("lbankDiagnosticReport");
    if (report) report.textContent = "در حال بررسی DNS، TLS و HTTP برای دو دامنه LBank…";
    try {
      const result = await bridge.testNetwork();
      renderDiagnostics(result);
      status(result.summary || "آزمایش شبکه پایان یافت.", !result.success);
    } catch (error) {
      const message = error.message || String(error);
      status(message, true);
      if (report) report.textContent = "آزمایش شبکه در خود برنامه با خطا متوقف شد: " + message;
    }
  }

  async function testAccount(accountId) {
    status("آزمایش مرحله‌ای DNS، TLS و API خصوصی LBank در حال اجراست…");
    const report = $("lbankDiagnosticReport");
    if (report) report.textContent = "در حال اجرای آزمایش؛ لطفاً پنجره را نبندید…";
    try {
      const result = await bridge.testConnection(accountId);
      renderDiagnostics(result);
      if (result.success) {
        const positionMode = result.positionMode === 0 ? "One-Way" : result.positionMode === 3 ? "Hedge" : "نامشخص";
        const marginMode = result.marginMode || "نامشخص";
        status("اتصال خصوصی موفق؛ V3؛ Linear Futures؛ تعداد موقعیت‌های برگشتی: " + result.positionCount + "؛ حالت موقعیت: " + positionMode + "؛ مارجین: " + marginMode + ". سفارش ثبت نشده است.");
      } else {
        status(result.summary || "آزمایش اتصال ناموفق بود؛ جزئیات در گزارش مرحله‌ای آمده است.", true);
      }
    } catch (error) {
      const message = error.message || String(error);
      status(message, true);
      if (report) report.textContent = "اجرای آزمایش در خود برنامه با خطا متوقف شد: " + message;
    }
  }

  async function saveAccount() {
    const name = $("lbankAccountName").value.trim();
    const apiKey = $("lbankApiKey").value.trim();
    const secretKey = $("lbankSecretKey").value.trim();
    if (!name || !apiKey || !secretKey) return status("نام حساب، API Key و Secret Key را کامل کنید.", true);
    if (!bridge) return status("اتصال خصوصی فقط در نسخه ویندوز Electron فعال است.", true);
    $("lbankSaveAccount").disabled = true;
    try {
      await bridge.saveAccount({ name, apiKey, secretKey });
      $("lbankApiKey").value = "";
      $("lbankSecretKey").value = "";
      $("lbankAccountName").value = "";
      await refreshAccounts();
      status("کلیدها با رمزنگاری امن ویندوز ذخیره شدند. اکنون تست اتصال را اجرا کنید.");
    } catch (error) {
      status(error.message || String(error), true);
    } finally {
      $("lbankSaveAccount").disabled = false;
    }
  }

  function bind() {
    if (!bridge) {
      $("lbankPrivateEnvironment").textContent = "این قابلیت فقط در نسخه ویندوز فعال است؛ نسخه وب به API خصوصی یا کلیدهای حساب دسترسی ندارد.";
      $("lbankSaveAccount").disabled = true;
      return;
    }
    $("lbankNetworkTest").addEventListener("click", testNetwork);
    $("lbankSaveAccount").addEventListener("click", saveAccount);
    refreshAccounts().catch(error => status(error.message || String(error), true));
  }

  return { bind };
}
