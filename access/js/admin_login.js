(function () {
  "use strict";

  const form = document.getElementById("adminLoginForm");
  const account = document.getElementById("adminAccount");
  const password = document.getElementById("adminPassword");
  const remember = document.getElementById("rememberAdmin");
  const error = document.getElementById("loginError");
  const submit = document.getElementById("loginSubmit");
  const reveal = document.getElementById("togglePassword");
  const rememberHint = document.getElementById("rememberHint");

  function clearError() {
    error.textContent = "";
    error.hidden = true;
    account.removeAttribute("aria-invalid");
    password.removeAttribute("aria-invalid");
  }

  function showError(message, field) {
    error.textContent = message;
    error.hidden = false;
    if (field) {
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }
  }

  reveal.addEventListener("click", function () {
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    reveal.setAttribute("aria-pressed", String(visible));
    reveal.setAttribute("aria-label", visible ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    reveal.classList.toggle("is-visible", visible);
  });

  document.getElementById("fillDemo").addEventListener("click", function () {
    account.value = "admin@novamall.vn";
    password.value = "Admin@123";
    clearError();
    submit.focus();
  });

  account.addEventListener("input", clearError);
  password.addEventListener("input", clearError);

  remember.addEventListener("change", function () {
    rememberHint.textContent = remember.checked ? "Trong 7 ngày" : "Đến khi đóng trình duyệt";
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    clearError();
    if (!account.value.trim()) {
      showError("Vui lòng nhập tài khoản quản trị.", account);
      return;
    }
    if (!password.value) {
      showError("Vui lòng nhập mật khẩu.", password);
      return;
    }

    const result = window.NovaAdminAuth.login(account.value, password.value, remember.checked);
    if (!result.ok) {
      showError(result.message, password);
      return;
    }

    submit.disabled = true;
    submit.setAttribute("aria-busy", "true");
    document.getElementById("loginSubmitText").textContent = "Đang vào trang quản trị…";
    window.location.replace("admin_home.html");
  });
})();
