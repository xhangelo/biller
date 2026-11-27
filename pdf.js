/* Offline A4 bill PDF generator — no external libraries.
 * Each page is drawn on a canvas (so any language/script in item names works),
 * encoded as JPEG and wrapped into a minimal, valid PDF file.
 */
(function () {
  'use strict';

  const DPI = 200;                       // print quality
  const MM = DPI / 25.4;                 // pixels per mm
  const PT = DPI / 72;                   // pixels per point (font size)
  const PAGE_W_MM = 210, PAGE_H_MM = 297;
  const W = Math.round(PAGE_W_MM * MM);
  const H = Math.round(PAGE_H_MM * MM);
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';

  const M = 15;                          // page margin (mm)
  const CONTENT_W = PAGE_W_MM - 2 * M;   // 180mm
  // Table columns (mm). Item name takes the remaining width.
  const COLS = [
    { key: 'sl',     title: 'Sl No',     w: 14, align: 'center' },
    { key: 'name',   title: 'Item Name', w: 0,  align: 'left' },
    { key: 'qty',    title: 'Qty',       w: 20, align: 'right' },
    { key: 'price',  title: 'Price',     w: 32, align: 'right' },
    { key: 'amount', title: 'Amount',    w: 36, align: 'right' },
  ];
  COLS[1].w = CONTENT_W - COLS.reduce((s, c) => s + c.w, 0);

  const ROW_PAD = 2.2;      // vertical padding inside a row (mm)
  const LINE_H = 5;         // line height for item text (mm)
  const HEAD_H = 9;         // table header height (mm)
  const FOOTER_H = 14;      // reserved at page bottom (mm)
  const TOTAL_H = 14;       // grand total box (mm)

  const px = (mm) => mm * MM;

  function font(ctx, sizePt, weight) {
    ctx.font = `${weight || 400} ${Math.round(sizePt * PT)}px ${FONT}`;
  }

  function text(ctx, str, xMm, yMm, align) {
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, px(xMm), px(yMm));
  }

  // Cuts a string to fit maxMm, adding an ellipsis when needed.
  function fit(ctx, str, maxMm) {
    const max = px(maxMm);
    if (ctx.measureText(str).width <= max) return str;
    let s = str;
    while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s + '…';
  }

  // Word-wraps a string to lines that fit maxMm (long words are broken).
  function wrap(ctx, str, maxMm) {
    const max = px(maxMm);
    const words = String(str).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (let word of words) {
      while (ctx.measureText(word).width > max) {           // break very long words
        let cut = word.length;
        while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > max) cut--;
        if (line) { lines.push(line); line = ''; }
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width <= max) line = test;
      else { if (line) lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  function newPage() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    return { canvas: c, ctx };
  }

  function hLine(ctx, x1, x2, y, widthMm, color) {
    ctx.strokeStyle = color || '#000';
    ctx.lineWidth = px(widthMm || 0.25);
    ctx.beginPath(); ctx.moveTo(px(x1), px(y)); ctx.lineTo(px(x2), px(y)); ctx.stroke();
  }
  function vLine(ctx, x, y1, y2, widthMm, color) {
    ctx.strokeStyle = color || '#000';
    ctx.lineWidth = px(widthMm || 0.25);
    ctx.beginPath(); ctx.moveTo(px(x), px(y1)); ctx.lineTo(px(x), px(y2)); ctx.stroke();
  }

  function colX(i) { return M + COLS.slice(0, i).reduce((s, c) => s + c.w, 0); }

  function cellX(i) {
    const c = COLS[i], x = colX(i), pad = 2.5;
    if (c.align === 'right') return x + c.w - pad;
    if (c.align === 'center') return x + c.w / 2;
    return x + pad;
  }

  // Draws the shop + bill header. Returns y (mm) where the table may start.
  function drawHeader(ctx, bill, first) {
    const s = bill.shop;
    let y = M + 6;
    ctx.fillStyle = '#000';

    if (first) {
      font(ctx, 18, 700);
      text(ctx, fit(ctx, s.name || 'Bill', CONTENT_W - 60), M, y);
      font(ctx, 9.5, 400);
      ctx.fillStyle = '#333';
      let ly = y + 6;
      const addrLines = String(s.address || '').split(/\n/).filter(Boolean);
      for (const l of addrLines.slice(0, 3)) { text(ctx, fit(ctx, l, CONTENT_W - 60), M, ly); ly += 4.6; }
      if (s.phone) { text(ctx, 'Phone: ' + s.phone, M, ly); ly += 4.6; }

      // Right side: BILL title, number, date
      ctx.fillStyle = '#1f4e79';
      font(ctx, 20, 700);
      text(ctx, 'BILL', PAGE_W_MM - M, y, 'right');
      ctx.fillStyle = '#000';
      font(ctx, 10, 400);
      text(ctx, 'Bill No: ' + bill.number, PAGE_W_MM - M, y + 6.5, 'right');
      text(ctx, 'Date: ' + bill.date, PAGE_W_MM - M, y + 11.5, 'right');

      y = Math.max(ly, y + 14) + 2;
      hLine(ctx, M, PAGE_W_MM - M, y, 0.5, '#1f4e79');
      y += 7;
      if (bill.customer) {
        font(ctx, 10.5, 400);
        text(ctx, 'Bill To: ', M, y);
        const lw = ctx.measureText('Bill To: ').width / MM;
        font(ctx, 10.5, 700);
        text(ctx, fit(ctx, bill.customer, CONTENT_W - lw), M + lw, y);
        y += 7;
      } else {
        y += 1;
      }
      return y;
    }

    // Continuation pages: compact header
    font(ctx, 10, 700);
    text(ctx, fit(ctx, s.name || 'Bill', CONTENT_W - 70), M, y);
    font(ctx, 10, 400);
    text(ctx, `Bill No: ${bill.number}  •  ${bill.date}  (continued)`, PAGE_W_MM - M, y, 'right');
    y += 3;
    hLine(ctx, M, PAGE_W_MM - M, y, 0.3, '#1f4e79');
    return y + 5;
  }

  function drawTableHead(ctx, y) {
    ctx.fillStyle = '#1f4e79';
    ctx.fillRect(px(M), px(y), px(CONTENT_W), px(HEAD_H));
    ctx.fillStyle = '#ffffff';
    font(ctx, 10, 700);
    COLS.forEach((c, i) => text(ctx, c.title, cellX(i), y + HEAD_H / 2 + 1.3, c.align));
    ctx.fillStyle = '#000';
    return y + HEAD_H;
  }

  // Outer border + column separators for a table segment on one page.
  function drawTableFrame(ctx, top, bottom) {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = px(0.3);
    ctx.strokeRect(px(M), px(top), px(CONTENT_W), px(bottom - top));
    for (let i = 1; i < COLS.length; i++) vLine(ctx, colX(i), top, bottom, 0.2, '#888');
  }

  /**
   * bill = { shop:{name,address,phone,footer}, number, date, customer,
   *          currency, items:[{name, qty, price, amount}], total, fmt(n) }
   * Returns array of canvases (one per A4 page).
   */
  function renderBill(bill) {
    const pages = [];
    const bottomLimit = PAGE_H_MM - M - FOOTER_H;
    let page = newPage();
    pages.push(page);
    let y = drawHeader(page.ctx, bill, true);
    let tableTop = y;
    y = drawTableHead(page.ctx, y);

    const nameW = COLS[1].w - 5;
    bill.items.forEach((it, idx) => {
      font(page.ctx, 10, 400);
      const lines = wrap(page.ctx, it.name, nameW);
      const rowH = Math.max(lines.length * LINE_H + ROW_PAD * 2 - 1, 8);
      const isLast = idx === bill.items.length - 1;
      const need = rowH + (isLast ? TOTAL_H + 4 : 0);

      if (y + need > bottomLimit) {
        drawTableFrame(page.ctx, tableTop, y);
        page = newPage();
        pages.push(page);
        y = drawHeader(page.ctx, bill, false);
        tableTop = y;
        y = drawTableHead(page.ctx, y);
      }

      const ctx = page.ctx;
      if (idx % 2 === 1) {                     // zebra stripes
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(px(M), px(y), px(CONTENT_W), px(rowH));
      }
      ctx.fillStyle = '#000';
      font(ctx, 10, 400);
      const base = y + ROW_PAD + 3.6;
      text(ctx, String(idx + 1), cellX(0), base, 'center');
      lines.forEach((l, li) => text(ctx, l, cellX(1), base + li * LINE_H, 'left'));
      text(ctx, fit(ctx, bill.fmtQty(it.qty), COLS[2].w - 4), cellX(2), base, 'right');
      text(ctx, fit(ctx, bill.fmt(it.price), COLS[3].w - 4), cellX(3), base, 'right');
      text(ctx, fit(ctx, bill.fmt(it.amount), COLS[4].w - 4), cellX(4), base, 'right');
      y += rowH;
      hLine(ctx, M, PAGE_W_MM - M, y, 0.15, '#bbb');
    });

    // Close table on last page
    if (!bill.items.length) {
      font(page.ctx, 10, 400);
      page.ctx.fillStyle = '#666';
      text(page.ctx, 'No items', PAGE_W_MM / 2, y + 6, 'center');
      y += 9;
    }
    drawTableFrame(page.ctx, tableTop, y);

    // Grand total box (right aligned, spanning Price + Amount columns and more)
    const ctx = page.ctx;
    const boxX = colX(2);
    const boxW = PAGE_W_MM - M - boxX;
    const by = y + 3;
    ctx.fillStyle = '#1f4e79';
    ctx.fillRect(px(boxX), px(by), px(boxW), px(TOTAL_H - 3));
    ctx.fillStyle = '#fff';
    font(ctx, 11.5, 700);
    text(ctx, 'GRAND TOTAL', boxX + 3, by + 7.2, 'left');
    font(ctx, 13, 700);
    const totalStr = (bill.currency ? bill.currency + ' ' : '') + bill.fmt(bill.total);
    text(ctx, fit(ctx, totalStr, boxW - 34), PAGE_W_MM - M - 2.5, by + 7.4, 'right');

    ctx.fillStyle = '#333';
    font(ctx, 9.5, 400);
    const itemCount = `Total items: ${bill.items.length}`;
    text(ctx, itemCount, M, by + 7.2, 'left');

    // Footers with page numbers
    pages.forEach((p, i) => {
      const c = p.ctx;
      const fy = PAGE_H_MM - M - 2;
      hLine(c, M, PAGE_W_MM - M, fy - 5, 0.2, '#999');
      c.fillStyle = '#555';
      font(c, 9, 400);
      if (bill.shop.footer) text(c, fit(c, bill.shop.footer, CONTENT_W - 30), M, fy, 'left');
      text(c, `Page ${i + 1} of ${pages.length}`, PAGE_W_MM - M, fy, 'right');
    });

    return pages.map((p) => p.canvas);
  }

  function canvasToJpeg(canvas) {
    return new Promise((resolve, reject) => {
      if (canvas.toBlob) {
        canvas.toBlob((b) => {
          if (!b) return reject(new Error('Could not encode page'));
          b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab)), reject);
        }, 'image/jpeg', 0.9);
      } else {
        const bin = atob(canvas.toDataURL('image/jpeg', 0.9).split(',')[1]);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        resolve(u);
      }
    });
  }

  // Builds a PDF where each page is one full-page JPEG image.
  async function buildPdf(canvases, title) {
    const enc = new TextEncoder();
    const parts = [];
    let len = 0;
    const offsets = [];
    const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };

    const ptW = 595.28, ptH = 841.89; // A4 in points
    const n = canvases.length;
    const pageObj = (i) => 4 + i * 3;
    const totalObjs = 3 + n * 3;       // 1 catalog, 2 pages, 3 info, then 3 per page

    push('%PDF-1.4\n%âãÏÓ\n');

    offsets[1] = len;
    push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets[2] = len;
    const kids = canvases.map((_, i) => `${pageObj(i)} 0 R`).join(' ');
    push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);

    offsets[3] = len;
    const safeTitle = String(title || 'Bill').replace(/[^\x20-\x7e]/g, '').replace(/([()\\])/g, '\\$1');
    push(`3 0 obj\n<< /Title (${safeTitle}) /Producer (Biller) >>\nendobj\n`);

    for (let i = 0; i < n; i++) {
      const jpeg = await canvasToJpeg(canvases[i]);
      const p = pageObj(i), c = p + 1, im = p + 2;

      offsets[p] = len;
      push(`${p} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
           `/Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${c} 0 R >>\nendobj\n`);

      const content = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im0 Do Q`;
      offsets[c] = len;
      push(`${c} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);

      offsets[im] = len;
      push(`${im} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvases[i].width} /Height ${canvases[i].height} ` +
           `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
      push(jpeg);
      push('\nendstream\nendobj\n');

      canvases[i].width = canvases[i].height = 0; // free memory
    }

    const xref = len;
    let x = `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= totalObjs; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(x);
    push(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

    return new Blob(parts, { type: 'application/pdf' });
  }

  async function generateBillPdf(bill) {
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) { /* ignore */ } }
    const canvases = renderBill(bill);
    const pages = canvases.length;
    const blob = await buildPdf(canvases, `Bill ${bill.number}`);
    return { blob, pages };
  }

  window.BillPdf = { generateBillPdf };
})();
