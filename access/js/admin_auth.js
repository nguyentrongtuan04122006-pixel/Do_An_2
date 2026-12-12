/* Frontend demo authentication only. A production site must verify admin access on its server. */
(function () {
  "use strict";

  const SESSION_KEY = "novamall.admin.session.v1";
  const SESSION_VERSION = 1;
  const DEMO_EMAIL = "admin@novamall.vn";
  const DEMO_PASSWORD = "Admin@123";

  function getStorage(remember) {
    try {
      return remember ? window.localStorage : window.sessionStorage;
    } catch (_) {
      return null;
    }
  }

  function removeSession(storage) {
    try {
      if (storage) storage.removeItem(SESSION_KEY);
    } catch (_) {
      // Storage can be disabled by browser privacy settings.
    }
  }

  function readSession(storage) {
    if (!storage) return null;
    try {
      const raw = storage.getItem(SESSION_KEY);
      if (!raw) return null;
      const session = JSON.parse(raw);
      if (
        !session ||
        session.version !== SESSION_VERSION ||
        session.role !== "admin" ||
        session.email !== DEMO_EMAIL ||
        typeof session.name !== "string" ||
        typeof session.expiresAt !== "number" ||
        !Number.isFinite(session.expiresAt) ||
        session.expiresAt <= Date.now()
      ) {
        removeSession(storage);
        return null;
      }
      return session;
    } catch (_) {
      removeSession(storage);
      return null;
    }
  }

  function getSession() {
    return readSession(getStorage(false)) || readSession(getStorage(true));
  }

  function login(account, password, remember) {
    const normalizedAccount = String(account || "").trim().toLowerCase();
    if (
      (normalizedAccount !== DEMO_EMAIL && normalizedAccount !== "admin") ||
      password !== DEMO_PASSWORD
    ) {
      return { ok: false, message: "Tài khoản hoặc mật khẩu chưa chính xác. Vui lòng thử lại." };
    }

    const storage = getStorage(Boolean(remember));
    if (!storage) {
      return { ok: false, message: "Trình duyệt chưa cho phép lưu phiên đăng nhập. Hãy bật bộ nhớ trang web rồi thử lại." };
    }

    const session = {
      version: SESSION_VERSION,
      role: "admin",
      name: "Quản trị viên",
      email: DEMO_EMAIL,
      expiresAt: Date.now() + (remember ? 7 * 24 : 8) * 60 * 60 * 1000
    };

    try {
      removeSession(getStorage(false));
      removeSession(getStorage(true));
      storage.setItem(SESSION_KEY, JSON.stringify(session));
      if (!readSession(storage)) throw new Error("Session was not stored");
      return { ok: true, session: session };
    } catch (_) {
      return { ok: false, message: "Không thể lưu phiên đăng nhập. Hãy cho phép bộ nhớ trang web rồi thử lại." };
    }
  }

  function logout() {
    removeSession(getStorage(false));
    removeSession(getStorage(true));
    window.location.replace("admin_login.html");
  }

  window.NovaAdminAuth = Object.freeze({ getSession: getSession, login: login, logout: logout });

  const filename = window.location.pathname.split("/").pop().toLowerCase();
  const isLoginPage = filename === "admin_login.html";
  function guardPage() {
    if (!/^admin_.*\.html$/.test(filename)) return;
    const session = getSession();
    if (!isLoginPage && !session) window.location.replace("admin_login.html");
    if (isLoginPage && session) window.location.replace("admin_home.html");
  }
  guardPage();
  // Browsers may restore a page from their back/forward cache after logout.
  window.addEventListener("pageshow", guardPage);
})();
