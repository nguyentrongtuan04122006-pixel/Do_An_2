
// Lấy danh sách tài khoản đã lưu
export function getUserList() {
    const users = JSON.parse(localStorage.getItem("userList")) || [];
    // Bổ sung dữ liệu mẫu theo yêu cầu cho tài khoản đã đăng ký này.
    const user = users.find(item => item.account === "nguyentrongtuan04122006@gmail.com");
    if (user) {
        let changed = false;
        if (!user.phone || !user.phone.trim()) {
            user.phone = "0900000000";
            changed = true;
        }
        if (!user.address || !user.address.trim()) {
            user.address = "123 Nguyễn Trãi, Phường Bến Thành, TP. Hồ Chí Minh";
            changed = true;
        }
        if (changed) saveUserList(users);
    }
    return users;
}

// Lưu danh sách tài khoản
export function saveUserList(userList) {
    localStorage.setItem("userList", JSON.stringify(userList));
}
