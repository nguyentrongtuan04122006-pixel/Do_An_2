(function () {
    // Địa chỉ của chính file layout.js này, dùng làm mốc để tìm components
    const scriptUrl = document.currentScript.src;
    const headerUrl = new URL("../../html/components/header.html", scriptUrl);
    const footerUrl = new URL("../../html/components/footer.html", scriptUrl);

    async function loadPart(selector, url) {
        const target = document.querySelector(selector);
        if (!target) return;

        const res = await fetch(url);
        if (!res.ok) {
            throw new Error("Không tải được " + url + " (" + res.status + ")");
        }
        target.innerHTML = await res.text();
    }

    async function loadLayout() {
        try {
            await Promise.all([
                loadPart("#header", headerUrl),
                loadPart("#footer", footerUrl)
            ]);
            initLogin();
            userMobile();
            initCategoryMenu();
            updateHeaderCartBadge();
            try {
                const searchModuleUrl = new URL("./search.js", scriptUrl);
                const { initSearch } = await import(searchModuleUrl.href);
                initSearch();
            } catch (err) {
                console.warn("Không thể tải search.js:", err);
            }
            if (typeof window.initHomeFeatures === "function") {
                window.initHomeFeatures();
            }
        } catch (error) {
            console.error("Lỗi tải giao diện:", error);
        }
    }

    loadLayout();
})();

let dropdownBound = false;

function initCategoryMenu() {
    const menu = document.querySelector(".navbar__menu");
    const category = document.querySelector(".navbar__menu-category");
    const closeButton = document.querySelector(".navbar__menu-close");
    const overlay = document.querySelector(".over_lay");
    if (!menu || !category || !closeButton || !overlay || menu.dataset.categoryMenuBound) return;
    menu.dataset.categoryMenuBound = "true";

    function setOpen(open) {
        category.classList.toggle("show", open);
        overlay.classList.toggle("show", open);
    }

    menu.addEventListener("click", event => {
        if (!category.contains(event.target) && !overlay.contains(event.target)) setOpen(true);
    });
    closeButton.addEventListener("click", () => setOpen(false));
    overlay.addEventListener("click", () => setOpen(false));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") setOpen(false);
    });
}

function initLogin() {
    const userLink = document.querySelector(".navbar__user-link");
    const userIcon = userLink?.querySelector(".material-symbols-outlined");
    const userAuth = document.querySelector("#user_auth");
    const userName = document.querySelector("#user_name");
    const userNameMobile = document.querySelector("#user_name_mobile");
    const login = document.querySelector(".navbar__user-login");
    const register = document.querySelector(".navbar__user-resgister");
    const logout = document.querySelector("#logout_btn");
    const userDropdown = document.querySelector("#user_dropdown");

    if (!userLink || !userName || !userAuth) return;

    const currentUser = JSON.parse(localStorage.getItem("currentUser"));

    if (currentUser) {
        const text = `Xin chào ${currentUser.fullname.trim().split(" ").pop()}`;
        userName.textContent = text;                          // desktop
        if (userNameMobile) userNameMobile.textContent = text; // mobile (trên header)
        if (userIcon) userIcon.style.display = "none";
        login.style.display = "none";
        register.style.display = "none";
        // Hiện dropdown menu (chứa cả đơn mua + đăng xuất)
        if (userDropdown) userDropdown.style.display = "";
    } else {
        userName.textContent = "";
        if (userNameMobile) userNameMobile.textContent = "";
        if (userIcon) userIcon.style.display = "";
        login.style.display = "";
        register.style.display = "";
        // Ẩn dropdown menu
        if (userDropdown) userDropdown.style.display = "none";
    }

    if (logout) {
        logout.onclick = function () {
            localStorage.removeItem("currentUser");
            updateHeaderCartBadge();
            window.location.href = "/html/index.html";
        };
    }

    updateHeaderCartBadge();
}

function updateHeaderCartBadge() {
    try {
        const currentUser = JSON.parse(localStorage.getItem("currentUser"));
        if (!currentUser) {
            document.querySelectorAll(".navbar__cart-count").forEach(badge => {
                badge.textContent = 0;
                badge.style.display = "none";
            });
            return;
        }

        const cartKey = `cart_user_${currentUser.id || currentUser.account}`;
        const cart = JSON.parse(localStorage.getItem(cartKey)) || [];
        const totalCount = cart.reduce((total, item) => total + (Number(item.quantity) || 1), 0);

        document.querySelectorAll(".navbar__cart-count").forEach(badge => {
            badge.textContent = totalCount;
            badge.style.display = totalCount > 0 ? "inline-block" : "none";
        });
    } catch (e) {
        console.error("Lỗi cập nhật giỏ hàng trên header:", e);
    }
}
function userMobile() {
    const userLink = document.querySelector(".navbar__user-link");
    const userAuth = document.querySelector(".navbar__user-auth");

    if (!userLink || !userAuth || dropdownBound) return;
    dropdownBound = true;

    function setOpen(open) {
        userAuth.classList.toggle("show", open);
        userLink.setAttribute("aria-expanded", String(open));
    }

    setOpen(false);

    userLink.addEventListener("click", function () {
        setOpen(!userAuth.classList.contains("show"));
    });

    // Bấm ra ngoài thì đóng
    document.addEventListener("click", function (e) {
        if (!userLink.contains(e.target) && !userAuth.contains(e.target)) {
            setOpen(false);
        }
    });

    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && userAuth.classList.contains("show")) {
            setOpen(false);
            userLink.focus();
        }
    });
}
