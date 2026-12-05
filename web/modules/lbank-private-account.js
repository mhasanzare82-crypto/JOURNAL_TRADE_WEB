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
      hint.textContent = "API Key: " + account.apiKeyHint + " · HmacSHA256 · V2";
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
      return;
    }
    activeAccountId = result.activeAccountId;
    accounts = result.accounts;
    $("lbankPrivateEnvironment").textContent = "نسخه ویندوز شناسایی شد؛ مخزن امن ویندوز آماده است. کلیدها از رابط کاربری قابل بازیابی نیستند.";
    renderAccounts();
  }

  async function testAccount(accountId) {
    status("در حال ارسال درخواست امضاشده فقط‌خواندنی به LBank…");
    try {
      const result = await bridge.testConnection(accountId);
      const positionMode = result.positionMode === 0 ? "One-Way" : result.positionMode === 3 ? "Hedge" : "در پاسخ موجود نبود";
      const marginMode = result.marginMode || "در پاسخ موجود نبود";
      status("اتصال خصوصی موفق؛ API V2؛ بازار Linear Futures؛ مجوز خواندن تأیید شد؛ تعداد موقعیت‌های برگشتی: " + result.positionCount + "؛ حالت موقعیت: " + positionMode + "؛ مارجین: " + marginMode + ". مجوز معامله باید در پنل API صرافی بررسی شود.");
    } catch (error) {
      status(error.message || String(error), true);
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
    $("lbankSaveAccount").addEventListener("click", saveAccount);
    refreshAccounts().catch(error => status(error.message || String(error), true));
  }

  return { bind };
}
