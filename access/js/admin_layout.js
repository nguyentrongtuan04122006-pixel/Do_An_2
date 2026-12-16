/* Shared presentation for the standalone NovaMall admin mockup. */
(() => {
  'use strict';
  const paths = {
    dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',
    'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M20 8v6M17 11h6"/><circle cx="9" cy="7" r="4"/>',
    store: '<path d="m3 9 2-6h14l2 6M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M4 12v9h16v-9M9 21v-7h6v7M9 9l1-6M15 9l-1-6"/>',
    tag: '<path d="m20 13-7 7a2 2 0 0 1-3 0L2 12V3h9l9 8a1.5 1.5 0 0 1 0 2Z"/><circle cx="7" cy="8" r="1"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    chart: '<path d="M3 3v18h18M7 16v-5M12 16V7M17 16v-9"/>',
    'arrow-up-right': '<path d="M7 17 17 7M7 7h10v10"/>',
    'arrow-down-right': '<path d="m7 7 10 10M7 17h10V7"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-left': '<path d="m15 6-6 6 6 6"/>',
    'chevron-right': '<path d="m9 6 6 6-6 6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
    eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    filter: '<path d="M3 4h18l-7 8v7l-4 2v-9L3 4Z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z"/><path d="m8.5 11.5 2.5 2.5 4.5-4.5"/>',
    ban: '<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',
    phone: '<path d="m5 3 4 1 1 4-3 2a15 15 0 0 0 7 7l2-3 4 1 1 4c-1 5-9 1-13-3S0 4 5 3Z"/>',
    x: '<path d="m6 6 12 12M6 18 18 6"/>',
    'arrow-right': '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M7 15h3M14 15h3"/>',
    box: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 5v10l9 5 9-5V8M12 13v10M7 5.8l9 5"/>',
    wallet: '<path d="M20 7V4H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V6M21 12h-5v4h5"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
    edit: '<path d="m15 5 4 4M4 20l4-1 12-12a2.8 2.8 0 0 0-4-4L4 15l-1 6Z"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    logout: '<path d="M9 4H4v16h5M10 12h11m-4-4 4 4-4 4"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
    sparkles: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
    bag: '<path d="M5 7h14l2 14H3L5 7ZM8 8V6a4 4 0 0 1 8 0v2"/>',
    laptop: '<rect x="5" y="3" width="14" height="12" rx="1"/><path d="m5 15-3 5h20l-3-5M9 18h6"/>',
    shirt: '<path d="m8 3-6 4 3 5 3-2v11h8V10l3 2 3-5-6-4a4 4 0 0 1-8 0Z"/>',
    home: '<path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8"/>',
    beauty: '<path d="M8 10h8v11H8zM9 10V5l6-3v8M8 14h8"/>',
    sports: '<path d="M7 8v8M3 6v12M17 8v8M21 6v12M3 12h18"/>'
  };
  const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  sprite.setAttribute('aria-hidden', 'true');
  sprite.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  sprite.innerHTML = '<defs>' + Object.entries(paths).map(([id, path]) => `<symbol id="icon-${id}" viewBox="0 0 24 24">${path}</symbol>`).join('') + '</defs>';
  document.body.prepend(sprite);
  document.querySelectorAll('use[href*="admin-icons.svg#"]').forEach(use => use.setAttribute('href', '#icon-' + use.getAttribute('href').split('#')[1]));
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  const page = document.body.dataset.adminPage || 'home';
  const navigation = [
    ['home', 'Tổng quan', 'dashboard', 'admin_home.html'],
    ['accounts', 'Quản lý tài khoản', 'users', 'admin_accounts.html'],
    ['shops', 'Quản lý shop', 'store', 'admin_shops.html'],
    ['promotions', 'Quản lý khuyến mãi', 'tag', 'admin_promotions.html'],
    ['categories', 'Danh mục sản phẩm', 'grid', 'admin_categories.html'],
    ['reports', 'Thống kê & báo cáo', 'chart', 'admin_reports.html']
  ];
  const title = (navigation.find(item => item[0] === page) || navigation[0])[1];
  const sidebar = document.getElementById('adminSidebar');
  if (sidebar) sidebar.innerHTML = `
    <a class="brand" href="admin_home.html" aria-label="NovaMall - Tổng quan quản trị">
      <span class="brand-mark">${icon('bag')}</span>
      <span class="brand-name">NovaMall<span class="brand-caption">ADMIN WORKSPACE</span></span>
    </a>
    <p class="nav-label">KHÔNG GIAN QUẢN TRỊ</p>
    <nav class="admin-nav" aria-label="Điều hướng quản trị">
      ${navigation.map(([key, label, symbol, href]) => `<a class="nav-item${page === key ? ' active' : ''}" href="${href}"${page === key ? ' aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span>${key === 'shops' ? '<span class="nav-count" title="2 shop mẫu chờ duyệt">2</span>' : ''}</a>`).join('')}
    </nav>
    <hr class="sidebar-divider">
    <p class="nav-label">LIÊN KẾT NHANH</p>
    <a class="nav-item" href="index.html">${icon('globe')}<span>Ghé thăm sàn mua sắm</span>${icon('arrow-up-right')}</a>
    <div class="sidebar-bottom">
      <div class="workspace-card"><div><span class="live-dot"></span>NovaMall Workspace</div><p>Không gian quản lý tập trung<br>cho một hệ sinh thái kết nối.</p></div>
      <div class="sidebar-profile"><span class="avatar">AD</span><div><strong>Quản trị viên</strong><small>Super Administrator</small></div><button type="button" class="icon-btn" data-logout aria-label="Đăng xuất" title="Đăng xuất">${icon('logout')}</button></div>
    </div>`;
  const header = document.getElementById('adminHeader');
  if (header) header.innerHTML = `
    <div class="header-left"><button type="button" class="icon-btn menu-toggle" id="adminMenuToggle" aria-label="Mở điều hướng" aria-expanded="false" aria-controls="adminSidebar">${icon('menu')}</button><div class="header-breadcrumb"><span>Không gian làm việc</span>${icon('chevron-right')}<strong>${title}</strong></div></div>
    <div class="header-right"><form class="header-search" action="admin_accounts.html" role="search">${icon('search')}<input type="search" name="q" id="adminGlobalSearch" placeholder="Tìm kiếm tài khoản..." aria-label="Tìm kiếm tài khoản">${page === "home" ? "" : "<kbd>Ctrl K</kbd>"}</form><button type="button" class="icon-btn notification-button" data-preview="Thông báo" title="Xem thông báo" aria-label="Xem thông báo">${icon('bell')}</button><span class="header-divider"></span><div class="header-profile"><span class="avatar">AD</span><div><strong>Quản trị viên</strong><small>Administrator</small></div></div></div>`;
  const toggle = document.getElementById('adminMenuToggle');
  const overlay = document.getElementById('sidebarOverlay');
  const closeSidebar = () => {
    sidebar?.classList.remove('is-open');
    if (sidebar) sidebar.inert = window.innerWidth <= 900;
    document.body.classList.remove('sidebar-open');
    if (overlay) overlay.hidden = true;
    toggle?.setAttribute('aria-expanded', 'false');
  };
  toggle?.addEventListener('click', () => {
    const opening = !sidebar.classList.contains('is-open');
    sidebar.classList.toggle('is-open', opening);
    sidebar.inert = !opening;
    document.body.classList.toggle('sidebar-open', opening);
    if (overlay) overlay.hidden = !opening;
    toggle.setAttribute('aria-expanded', String(opening));
  });
  overlay?.addEventListener('click', closeSidebar);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && sidebar?.classList.contains('is-open')) {
      closeSidebar();
      toggle?.focus();
    }
    if (page !== "home" && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      const search = document.getElementById("adminGlobalSearch");
      if (search && getComputedStyle(search.closest("form")).display !== "none") { event.preventDefault(); search.focus(); }
    }
  });
  const media = window.matchMedia('(min-width: 901px)');
  media.addEventListener('change', closeSidebar);
  closeSidebar();
  document.querySelectorAll('[data-logout]').forEach(button => button.addEventListener('click', () => window.NovaAdminAuth.logout()));
})();
