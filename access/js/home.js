function show_closeSearch() {
    const search_input = document.querySelector('.navbar__search-input-text');
    const search_icon = document.querySelector('.navbar__search-icon');
    const search = document.querySelector('.navbar__search');
    if (!search_icon || !search_input || !search) return;

    search_icon.addEventListener('click', function () {
        if (window.innerWidth <= 992 && !search_input.value.trim()) {
            search_input.classList.toggle('active');
            search.classList.toggle('navbar__search-color');
            if (search_input.classList.contains('active')) {
                search_input.focus();
            }
        }
    });
}

function Count_time() {
    const hours = document.querySelector('.flashsale__left-hour');
    const minutes = document.querySelector('.flashsale__left-minutes');
    const seconds = document.querySelector('.flashsale__left-second');
    let time = Number(hours.textContent) * 3600 + Number(minutes.textContent) * 60 + Number(seconds.textContent);
    // kiểm tra xem có đủ 2 chữ số ko
    function check_time(n) {
        return n < 10 ? "0" + n : n;
    }
    function show_time() {
        hours.textContent = check_time(Math.floor(time / 3600));
        minutes.textContent = check_time(Math.floor((time % 3600) / 60));
        seconds.textContent = check_time(Math.floor(time % 60))
    }
    let timer = setInterval(function () {
        time = time - 1;
        show_time();
        if (time <= 0) {
            clearInterval(timer);
        }
    }, 1000)
}


// Khởi tạo các chức năng sau khi HTML header đã được tải
window.initHomeFeatures = function () {
    show_closeSearch();
    Count_time();
};
