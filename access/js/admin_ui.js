/* Presentation interactions for sample data. No changes are sent to a server. */
(() => {
  'use strict';
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const normalize = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
  let toastTimer;
  const toast = message => {
    const target = document.getElementById('adminToast');
    if (!target) return;
    clearTimeout(toastTimer);
    target.textContent = message;
    target.hidden = false;
    toastTimer = setTimeout(() => { target.hidden = true; }, 4500);
  };

  document.querySelectorAll('[data-table]').forEach(panel => {
    const rows = Array.from(panel.querySelectorAll('tbody tr[data-search]'));
    const search = panel.querySelector('[data-table-search]');
    const statusSelect = panel.querySelector('[data-table-status]');
    const categorySelect = panel.querySelector('[data-table-category]');
    const count = panel.querySelector('[data-result-count]');
    const numericCount = count && /^\d+$/.test(count.textContent.trim());
    const table = panel.querySelector('table');
    let role = 'all';
    let status = '';
    if (!table) return;
    const emptyRow = table.tBodies[0].insertRow();
    const emptyCell = emptyRow.insertCell();
    emptyCell.colSpan = table.tHead.rows[0].cells.length;
    emptyCell.className = 'empty-cell';
    emptyCell.textContent = 'Không tìm thấy kết quả phù hợp. Hãy thử từ khóa hoặc bộ lọc khác.';
    emptyRow.hidden = true;
    const update = () => {
      const query = normalize(search?.value || '');
      let total = 0;
      rows.forEach(row => {
        const matches = normalize(row.dataset.search).includes(query) &&
          (role === 'all' || row.dataset.role === role) &&
          (!status || row.dataset.status === status) &&
          (!categorySelect?.value || row.dataset.category === categorySelect.value);
        row.hidden = !matches;
        if (matches) total++;
      });
      emptyRow.hidden = total !== 0;
      if (count) {
        count.textContent = numericCount ? total : `Hiển thị ${total} / ${rows.length} kết quả mẫu`;
        count.setAttribute('aria-live', 'polite');
      }
    };
    search?.addEventListener('input', update);
    categorySelect?.addEventListener('change', update);
    statusSelect?.addEventListener('change', () => {
      status = statusSelect.value;
      panel.querySelectorAll('.tab[data-filter-status]').forEach(tab => {
        const active = tab.dataset.filterStatus === status;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-pressed', String(active));
      });
      update();
    });
    panel.querySelectorAll('[data-filter-role]').forEach(button => button.addEventListener('click', () => {
      role = button.dataset.filterRole;
      panel.querySelectorAll('.tab[data-filter-role]').forEach(tab => {
        const active = tab.dataset.filterRole === role;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-pressed', String(active));
      });
      update();
    }));
    panel.querySelectorAll('[data-filter-status]').forEach(button => button.addEventListener('click', () => {
      status = button.dataset.filterStatus;
      if (statusSelect) statusSelect.value = status;
      panel.querySelectorAll('.tab[data-filter-status]').forEach(tab => {
        const active = tab.dataset.filterStatus === status;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-pressed', String(active));
      });
      update();
    }));
    if (document.body.dataset.adminPage === 'accounts' && search) search.value = new URLSearchParams(location.search).get('q') || '';
    update();
  });

  const dialog = document.createElement('dialog');
  dialog.className = 'admin-dialog';
  dialog.setAttribute('aria-labelledby', 'adminDialogTitle');
  document.body.append(dialog);
  let lastTrigger;
  const openDialog = (title, content, extra = '') => {
    lastTrigger = document.activeElement;
    dialog.innerHTML = `<div class="dialog-heading"><h2 id="adminDialogTitle">${escapeHTML(title)}</h2><button class="icon-btn" type="button" data-close-dialog aria-label="Đóng cửa sổ">${icon('x')}</button></div><div class="dialog-body">${content}</div><div class="dialog-footer">${extra}<button class="btn btn-secondary" type="button" data-close-dialog>Đóng</button></div>`;
    dialog.showModal();
  };
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-close-dialog]')) dialog.close();
    if (event.target === dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
    }
  });
  dialog.addEventListener('close', () => lastTrigger?.focus());
  const detailList = entries => `<dl class="detail-list">${entries.map(([label, value]) => `<dt>${escapeHTML(label)}</dt><dd>${escapeHTML(value)}</dd>`).join('')}</dl>`;
  const field = (label, placeholder, type = 'text') => `<label class="preview-field">${escapeHTML(label)}<input type="${type}" placeholder="${escapeHTML(placeholder)}"></label>`;
  const note = `<div class="preview-note">${icon('info')}Bản xem trước giao diện · Thông tin chưa được lưu.</div>`;
  const preview = button => {
    const kind = button.dataset.preview;
    const title = button.dataset.title || kind;
    const row = button.closest('tr');
    if (kind === 'Thông báo') {
      openDialog('Thông báo', `<p>Các hoạt động dưới đây dùng để minh họa giao diện quản trị.</p><div class="activity-list" style="padding:0"><div class="activity-item"><span class="stat-icon orange">${icon('store')}</span><div><p><strong>2 gian hàng chờ duyệt</strong></p><small>Xem các hồ sơ mới trong mục Quản lý shop.</small></div></div><div class="activity-item"><span class="stat-icon blue">${icon('tag')}</span><div><p><strong>Chiến dịch 12.12 sắp bắt đầu</strong></p><small>Thời gian dự kiến: 12 – 15/12/2026.</small></div></div></div>`, '<a href="admin_shops.html" class="btn btn-primary">Xem gian hàng</a>');
      return;
    }
    let fields;
    let resolvedTitle = title;
    if (/account|tài khoản/i.test(kind)) {
      resolvedTitle = button.dataset.title || 'Thêm tài khoản';
      fields = field('Họ và tên', 'Nhập họ và tên') + field('Địa chỉ email', 'email@example.com', 'email') + '<label class="preview-field">Vai trò<select><option>Người mua</option><option>Người bán</option></select></label>';
    } else if (/shop|gian hàng/i.test(kind)) {
      fields = field('Tên gian hàng', row?.querySelector('.cell-title')?.textContent || 'Nhập tên gian hàng') + field('Email chủ gian hàng', 'shop@example.com', 'email') + '<label class="preview-field">Ngành hàng<select><option>Điện tử & Công nghệ</option><option>Thời trang & Phụ kiện</option><option>Nhà cửa & Đời sống</option><option>Làm đẹp</option></select></label>';
      if (!button.dataset.title && kind === 'create-shop') resolvedTitle = 'Thêm gian hàng';
    } else if (/danh mục|categor/i.test(kind)) {
      fields = field('Tên danh mục', row?.querySelector('.cell-title')?.textContent || 'Nhập tên danh mục') + field('Mã danh mục', 'Ví dụ: DM009') + '<label class="preview-field">Trạng thái<select><option>Đang hiển thị</option><option>Tạm ẩn</option></select></label>';
    } else if (/khuyến mãi|promotion/i.test(kind)) {
      fields = field('Tên chương trình', row?.querySelector('.cell-title')?.textContent || 'Nhập tên chương trình') + field('Mã khuyến mãi', 'Ví dụ: NOVASALE') + field('Mức giảm (%)', 'Nhập mức giảm', 'number') + field('Ngày bắt đầu', '', 'date') + field('Ngày kết thúc', '', 'date');
    } else {
      fields = field('Tên', 'Nhập thông tin') + '<label class="preview-field">Ghi chú<textarea rows="3" placeholder="Nội dung ghi chú"></textarea></label>';
    }
    openDialog(resolvedTitle, `<p>Xem trước bố cục biểu mẫu quản trị.</p><div class="preview-fields">${fields}</div>${note}`);
  };
  document.addEventListener('click', event => {
    const previewButton = event.target.closest('[data-preview]');
    if (previewButton) { preview(previewButton); return; }
    const detailButton = event.target.closest('[data-detail]');
    if (detailButton) {
      const row = detailButton.closest('tr');
      const data = detailButton.dataset;
      const entries = [];
      const labels = { name: 'Tên', id: 'Mã', email: 'Email', owner: 'Chủ gian hàng', roleText: 'Vai trò', statusLabel: 'Trạng thái' };
      Object.entries(labels).forEach(([key, label]) => {
        if (data[key] && (data.detail === 'accounts' || key === 'name' || key === 'id')) entries.push([label, data[key]]);
      });
      if (data.detail !== 'accounts' && row) {
        const headers = row.closest('table').tHead.rows[0].cells;
        Array.from(row.cells).slice(1, -1).forEach((cell, index) => entries.push([headers[index + 1].textContent.trim(), cell.innerText.replace(/\s+/g, ' ').trim()]));
      }
      openDialog('Thông tin chi tiết', '<p>Thông tin mẫu để xem trước giao diện quản trị.</p>' + detailList(entries));
      return;
    }
    const exportButton = event.target.closest('[data-export]');
    if (exportButton) {
      const table = document.querySelector('.admin-table');
      if (!table) return;
      const lines = [];
      const report = document.body.dataset.adminPage === 'reports';
      if (report) lines.push(['Báo cáo NovaMall — Dữ liệu minh họa', 'Tháng 12/2026'], ['Tổng doanh thu', '1.284.000.000 VND'], ['Đơn hoàn thành', '8.462'], []);
      Array.from(table.rows).filter(row => !row.hidden).forEach(row => {
        const cells = Array.from(row.cells).filter(cell => !cell.querySelector('.row-actions') && cell.textContent.trim() !== 'Thao tác');
        lines.push(cells.map(cell => cell.innerText.replace(/\s+/g, ' ').trim()));
      });
      const csv = '\uFEFF' + lines.map(line => line.map(cell => '"' + String(cell).replace(/"/g, '""') + '"').join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `novamall-${document.body.dataset.adminPage}-mau.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Đã xuất dữ liệu mẫu ra tệp CSV.');
    }
  });
})();
