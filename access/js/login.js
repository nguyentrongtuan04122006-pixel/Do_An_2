
import { getUserList } from "./customer.js";

// Hiển thị lỗi
function showError(id, message) {
    document.querySelector(`#${id}_error`).textContent = message;
    const input = document.getElementById(id);
    input.setAttribute("aria-invalid", "true");
    input.focus();
}

// Email không phân biệt hoa/thường; số điện thoại có thể chứa dấu cách, chấm hoặc gạch nối.
function normalizeLoginAccount(value) {
    const account = String(value || "").trim().toLowerCase();
    return account.includes("@") ? account : account.replace(/[\s.()-]/g, "");
}

// Hàm đăng nhập
function login() {
    const loginForm = document.querySelector(".login__form");

    loginForm.querySelectorAll("input").forEach(input => {
        input.addEventListener("input", () => {
            document.getElementById(`${input.id}_error`).textContent = "";
            input.removeAttribute("aria-invalid");
        });
    });

    loginForm.addEventListener("submit", function (e) {
        e.preventDefault();

        // Lấy dữ liệu
        const account = normalizeLoginAccount(document.querySelector("#account").value);
        const password = document.querySelector("#password").value;

        // Xóa lỗi cũ
        document.querySelectorAll(".login__error").forEach(label => {
            label.textContent = "";
        });
        loginForm.querySelectorAll("input").forEach(input => {
            input.removeAttribute("aria-invalid");
        });

        // Kiểm tra dữ liệu
        if (!account) {
            showError("account", "Vui lòng nhập số điện thoại hoặc email!");
            return;
        }

        if (!password) {
            showError("password", "Vui lòng nhập mật khẩu!");
            return;
        }

        // Lấy danh sách tài khoản
        const userList = getUserList();

        // Đăng nhập bằng email/tài khoản đã đăng ký hoặc số điện thoại liên hệ.
        const user = userList.find(item =>
            normalizeLoginAccount(item.account) === account ||
            normalizeLoginAccount(item.phone) === account
        );

        if (!user) {
            showError("account", "Tài khoản không tồn tại!");
            return;
        }

        // Kiểm tra trạng thái
        if (user.status === "BI_KHOA") {
            showError("account", "Tài khoản của bạn đã bị khóa!");
            return;
        }

        // Kiểm tra mật khẩu
        if (user.password !== password) {
            showError("password", "Mật khẩu không chính xác!");
            return;
        }

        // Lưu người dùng đang đăng nhập
        const currentUser = {
            id: user.id,
            fullname: user.fullname,
            account: user.account,
            address: user.address || "",
            phone: user.phone || (/^0[0-9]{9}$/.test(user.account || "") ? user.account : ""),
            role: user.role,
            status: user.status
        };

        localStorage.setItem("currentUser", JSON.stringify(currentUser));

        // Chuyển về trang chủ
        window.location.href = "./index.html";
    });
}

// Gọi hàm đăng nhập
login();
