import { getUserList, saveUserList } from "./customer.js";

function showError(id, message) {
    document.querySelector(`#${id}_error`).textContent = message;
}

function register() {
    const registerForm = document.querySelector(".register__form");

    registerForm.addEventListener("submit", function (e) {
        e.preventDefault();

        // Lấy dữ liệu
        const fullname = document.querySelector("#fullname").value.trim();
        const account = document.querySelector("#account").value.trim();
        const phone = document.querySelector("#phone").value.trim().replace(/[\s.-]/g, "");
        const address = document.querySelector("#address").value.trim();
        const password = document.querySelector("#password").value;
        const repassword = document.querySelector("#repassword").value;

        // Xóa lỗi cũ
        document.querySelectorAll(".register__error").forEach(label => {
            label.textContent = "";
        });

        // Kiểm tra họ tên
        if (!fullname) {
            showError("fullname", "Vui lòng nhập họ và tên!");
            return;
        }

        // Kiểm tra tài khoản
        if (!account) {
            showError("account", "Vui lòng nhập số điện thoại hoặc email!");
            return;
        }

        const phoneRegex = /^(0[0-9]{9})$/;
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!phoneRegex.test(account) && !emailRegex.test(account)) {
            showError("account", "Vui lòng nhập số điện thoại hoặc email hợp lệ!");
            return;
        }

        // Số liên hệ được lưu riêng, kể cả khi tài khoản đăng nhập là email.
        if (!phone) {
            showError("phone", "Vui lòng nhập số điện thoại liên hệ!");
            return;
        }
        if (!phoneRegex.test(phone)) {
            showError("phone", "Số điện thoại phải có 10 chữ số và bắt đầu bằng 0!");
            return;
        }

        // Kiểm tra địa chỉ
        if (!address) {
            showError("address", "Vui lòng nhập địa chỉ!");
            return;
        }

        if (address.length < 10) {
            showError("address", "Địa chỉ quá ngắn, vui lòng nhập đầy đủ!");
            return;
        }

        // Kiểm tra mật khẩu
        if (!password) {
            showError("password", "Vui lòng nhập mật khẩu!");
            return;
        }

        if (password.length < 8) {
            showError("password", "Mật khẩu phải có ít nhất 8 ký tự!");
            return;
        }

        // Kiểm tra xác nhận mật khẩu
        if (!repassword) {
            showError("repassword", "Vui lòng xác nhận mật khẩu!");
            return;
        }

        if (password !== repassword) {
            showError("repassword", "Mật khẩu xác nhận không khớp!");
            return;
        }

        // Lấy danh sách tài khoản
        const userList = getUserList();

        // Kiểm tra tài khoản đã tồn tại
        const existingUser = userList.find(user => user.account === account);

        if (existingUser) {
            showError("account", "Tài khoản đã tồn tại!");
            return;
        }

        // Tạo tài khoản mới
        const newUser = {
            id: userList.length > 0
                ? Math.max(...userList.map(user => user.id)) + 1
                : 1,
            fullname: fullname,
            account: account,
            phone: phone,
            address: address,
            password: password,
            role: "NGUOI_MUA",
            status: "HOAT_DONG"
        };

        userList.push(newUser);
        saveUserList(userList);

        registerForm.reset();
        window.location.href = "./login.html";
    });
}

register();