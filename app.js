(function () {
  'use strict';

  const STORE_KEY = 'biller.v1';
  const $ = (id) => document.getElementById(id);

  // ---------- State & persistence ----------
  const defaults = () => ({
    items: [],          // [{id, name, qty, price}]
    customer: '',
    billNo: 1,
    settings: { name: 'My Shop', address: '', phone: '', currency: '', footer: 'Thank you for your business!' },
    catalog: {},        // remembered items: { lowercased name: {name, price} }
  });

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaults();
      const d = JSON.parse(raw);
      const base = defaults();
      return {
        ...base, ...d,
        settings: { ...base.settings, ...(d.settings || {}) },
        items: Array.isArray(d.items) ? d.items : [],
        catalog: d.catalog || {},
      };
    } catch (e) {
      return defaults();
    }
  }

  let state = load();
  let editingId = null;
  let lastPdf = null; // {blob, url, fileName}

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('Could not save — storage is full or blocked'); }
  }

  // ---------- Helpers ----------
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const amountOf = (it) => round2(it.qty * it.price);
  const fmt = (n) => Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtQty = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 3 });
  const money = (n) => (state.settings.currency ? state.settings.currency + ' ' : '') + fmt(n);
  const total = () => round2(state.items.reduce((s, it) => s + amountOf(it), 0));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const today = () => new Date().toLocaleDateString('en-GB'); // dd/mm/yyyy
  const isoDay = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  // ---------- Rendering ----------
  function render() {
    $('billNo').textContent = state.billNo;
    $('billDate').textContent = today();
    if (document.activeElement !== $('customer')) $('customer').value = state.customer;

    const list = $('itemList');
    list.replaceChildren();
    state.items.forEach((it, i) => {
      const li = el('li', 'item' + (it.id === editingId ? ' editing' : ''));
      li.append(el('span', 'sl', String(i + 1)));

      const info = el('div', 'info');
      info.append(el('div', 'name', it.name));
      info.append(el('div', 'calc', `${fmtQty(it.qty)} × ${fmt(it.price)}`));
      li.append(info);
      li.append(el('div', 'amount', fmt(amountOf(it))));

      const actions = el('div', 'actions');
      const bEdit = el('button', 'btn-edit', 'Edit');
      bEdit.type = 'button';
      bEdit.addEventListener('click', () => startEdit(it.id));
      const bDel = el('button', 'btn-del', 'Delete');
      bDel.type = 'button';
      bDel.addEventListener('click', () => removeItem(it.id));
      actions.append(bEdit, bDel);
      li.append(actions);
      list.append(li);
    });

    $('emptyMsg').hidden = state.items.length > 0;
    $('itemCount').textContent = state.items.length;
    $('grandTotal').textContent = money(total());
    $('btnPdf').disabled = state.items.length === 0;

    const dl = $('pastItems');
    dl.replaceChildren();
    Object.values(state.catalog)
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((c) => { const o = document.createElement('option'); o.value = c.name; dl.append(o); });
  }

  function updatePreview() {
    const q = parseFloat($('itemQty').value) || 0;
    const p = parseFloat($('itemPrice').value) || 0;
    $('linePreview').textContent = fmt(round2(q * p));
  }

  // ---------- Item add / edit / delete ----------
  function resetForm() {
    editingId = null;
    $('itemForm').reset();
    $('itemQty').value = 1;
    $('formTitle').textContent = 'Add item';
    $('btnSubmit').textContent = 'Add item';
    $('btnCancelEdit').hidden = true;
    updatePreview();
  }

  function startEdit(id) {
    const it = state.items.find((x) => x.id === id);
    if (!it) return;
    editingId = id;
    $('itemName').value = it.name;
    $('itemQty').value = it.qty;
    $('itemPrice').value = it.price;
    $('formTitle').textContent = 'Edit item #' + (state.items.indexOf(it) + 1);
    $('btnSubmit').textContent = 'Save changes';
    $('btnCancelEdit').hidden = false;
    updatePreview();
    render();
    $('itemForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
    $('itemName').focus({ preventScroll: true });
  }

  function removeItem(id) {
    const it = state.items.find((x) => x.id === id);
    if (!it) return;
    if (!confirm(`Delete "${it.name}"?`)) return;
    state.items = state.items.filter((x) => x.id !== id);
    if (editingId === id) resetForm();
    save();
    render();
    toast('Item deleted');
  }

  $('itemForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('itemName').value.trim().replace(/\s+/g, ' ');
    const qty = parseFloat($('itemQty').value);
    const price = parseFloat($('itemPrice').value);
    if (!name) return toast('Enter an item name');
    if (!(qty > 0)) return toast('Quantity must be more than 0');
    if (!(price >= 0)) return toast('Enter a valid price');

    if (editingId) {
      const it = state.items.find((x) => x.id === editingId);
      if (it) Object.assign(it, { name, qty, price });
      toast('Item updated');
    } else {
      state.items.push({ id: uid(), name, qty, price });
      toast('Item added');
    }
    state.catalog[name.toLowerCase()] = { name, price };
    save();
    resetForm();
    render();
    $('itemName').focus();
  });

  $('btnCancelEdit').addEventListener('click', () => { resetForm(); render(); });
  $('itemQty').addEventListener('input', updatePreview);
  $('itemPrice').addEventListener('input', updatePreview);

  // Picking a remembered item fills in its last price
  $('itemName').addEventListener('change', () => {
    const c = state.catalog[$('itemName').value.trim().toLowerCase()];
    if (c && !editingId && !$('itemPrice').value) { $('itemPrice').value = c.price; updatePreview(); }
  });

  $('customer').addEventListener('input', () => { state.customer = $('customer').value; save(); });

  // ---------- New bill ----------
  $('btnNewBill').addEventListener('click', () => {
    if (state.items.length && !confirm('Start a new bill? Current items will be cleared.')) return;
    if (state.items.length) state.billNo = (parseInt(state.billNo, 10) || 0) + 1;
    state.items = [];
    state.customer = '';
    $('customer').value = '';
    resetForm();
    save();
    render();
    toast('New bill #' + state.billNo);
  });

  // ---------- Settings ----------
  $('btnSettings').addEventListener('click', () => {
    const s = state.settings;
    $('setName').value = s.name;
    $('setAddress').value = s.address;
    $('setPhone').value = s.phone;
    $('setCurrency').value = s.currency;
    $('setFooter').value = s.footer;
    $('setBillNo').value = state.billNo;
    $('settingsDlg').showModal();
  });

  $('settingsDlg').addEventListener('close', () => {
    if ($('settingsDlg').returnValue !== 'save') return;
    state.settings = {
      name: $('setName').value.trim(),
      address: $('setAddress').value.trim(),
      phone: $('setPhone').value.trim(),
      currency: $('setCurrency').value.trim(),
      footer: $('setFooter').value.trim(),
    };
    const n = parseInt($('setBillNo').value, 10);
    if (n > 0) state.billNo = n;
    save();
    render();
    toast('Settings saved');
  });

  // ---------- PDF ----------
  $('btnPdf').addEventListener('click', async () => {
    if (!state.items.length) return;
    const btn = $('btnPdf');
    btn.disabled = true;
    btn.textContent = 'Generating…';
    try {
      const bill = {
        shop: state.settings,
        number: state.billNo,
        date: today(),
        customer: state.customer.trim(),
        currency: state.settings.currency,
        items: state.items.map((it) => ({ ...it, amount: amountOf(it) })),
        total: total(),
        fmt, fmtQty,
      };
      const { blob, pages } = await window.BillPdf.generateBillPdf(bill);
      if (lastPdf) URL.revokeObjectURL(lastPdf.url);
      const fileName = `Bill-${state.billNo}-${isoDay()}.pdf`;
      lastPdf = { blob, url: URL.createObjectURL(blob), fileName };

      $('pdfInfo').textContent = `${fileName} · ${pages} page${pages > 1 ? 's' : ''} · ${Math.ceil(blob.size / 1024)} KB`;
      const file = new File([blob], fileName, { type: 'application/pdf' });
      $('btnSharePdf').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      $('pdfDlg').showModal();
    } catch (err) {
      console.error(err);
      alert('Could not create PDF: ' + err.message);
    } finally {
      btn.textContent = 'Generate PDF';
      btn.disabled = state.items.length === 0;
    }
  });

  function downloadPdf() {
    const a = document.createElement('a');
    a.href = lastPdf.url;
    a.download = lastPdf.fileName;
    document.body.append(a);
    a.click();
    a.remove();
  }

  $('btnOpenPdf').addEventListener('click', () => {
    if (!lastPdf) return;
    const w = window.open(lastPdf.url, '_blank');
    if (!w) downloadPdf(); // popup blocked → fall back to download
  });
  $('btnDownloadPdf').addEventListener('click', () => { if (lastPdf) { downloadPdf(); toast('Saved to Downloads'); } });
  $('btnSharePdf').addEventListener('click', async () => {
    if (!lastPdf) return;
    const file = new File([lastPdf.blob], lastPdf.fileName, { type: 'application/pdf' });
    try { await navigator.share({ files: [file], title: lastPdf.fileName }); }
    catch (e) { if (e.name !== 'AbortError') toast('Sharing failed'); }
  });
  $('btnClosePdf').addEventListener('click', () => $('pdfDlg').close());

  // ---------- Offline support ----------
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  // Ask the browser not to evict our saved data
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // Keep the date fresh if the app stays open past midnight
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

  resetForm();
  render();
})();
