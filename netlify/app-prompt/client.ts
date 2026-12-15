// Script phía trình duyệt của gợi ý mở/tải app — viết dạng CHUỖI JS thuần để trình đóng gói không chèn gì vào.
// Không bao giờ tự chuyển trang: không hẹn giờ, không gán location; chỉ có liên kết để người dùng chạm.
//  · Safari trên iPhone/iPad: không vẽ gì (đã có Smart App Banner của Apple).
//  · Zalo / trình duyệt khác: thanh dưới "Mở trong TeamLab" + "Tải ứng dụng" + nút đóng; trang web vẫn dùng bình thường.
export const APP_PROMPT_CLIENT = `function (data) {
  try {
    var w = window, d = document, ua = navigator.userAgent || '';
    if (w.top !== w.self || w.Capacitor) return;
    var ios = /iPhone|iPad|iPod/.test(ua), android = /Android/.test(ua);
    var target = ios ? data.ios : android ? data.android : null;
    if (!target) return;
    var inApp = /Zalo|FBAN|FBAV|FB_IAB|Instagram|Line\\/|MicroMessenger/.test(ua) || (android && /; wv\\)/.test(ua));
    if (ios && !inApp && /Version\\/[\\d.]+.*Safari\\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\\/|GSA\\//.test(ua)) return;
    var KEY = 'tva-app-prompt-closed';
    try { var at = Number(w.localStorage.getItem(KEY)); if (at && Date.now() - at < 7 * 864e5) return; } catch (e) {}

    var el = function (tag, css, text) { var n = d.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };
    var bar = el('div', 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;box-sizing:border-box;background:#f2f2f7;color:#1d1d1f;border-top:1px solid rgba(60,60,67,.2);box-shadow:0 -4px 18px rgba(0,0,0,.18);padding:10px 12px calc(10px + env(safe-area-inset-bottom));font:14px/1.35 -apple-system,BlinkMacSystemFont,Roboto,sans-serif;text-align:left');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Mở bằng ứng dụng TVA Guitar');
    bar.setAttribute('data-testid', 'tva-app-prompt');
    var inner = el('div', 'max-width:480px;margin:0 auto');
    var head = el('div', 'display:flex;align-items:center;gap:8px');
    var text = el('div', 'flex:1;min-width:0');
    text.appendChild(el('div', 'font-weight:700;font-size:15px', 'Mở bằng app TVA Guitar'));
    text.appendChild(el('div', 'color:#6e6e73;font-size:12px', 'Bạn vẫn xem và nghe được ngay trên web.'));
    var close = el('button', 'flex:none;width:44px;height:44px;margin:-4px -8px -4px 0;border:0;background:none;color:#6e6e73;font-size:22px;line-height:1;cursor:pointer', '\\u00d7');
    close.type = 'button';
    close.setAttribute('aria-label', 'Đóng, tiếp tục trên web');
    head.appendChild(text); head.appendChild(close);
    var row = el('div', 'display:flex;gap:8px;margin-top:8px');
    var link = function (label, href, primary, id) {
      var a = el('a', 'flex:1;display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:12px;font-weight:600;font-size:15px;text-decoration:none;text-align:center;' + (primary ? 'background:#7050b5;color:#fff' : 'background:#fff;color:#7050b5'), label);
      a.href = href; a.setAttribute('data-testid', id);
      return a;
    };
    row.appendChild(link('Mở trong TeamLab', target.open, true, 'tva-app-open'));
    var store = link('Tải ứng dụng', target.store, false, 'tva-app-store');
    store.rel = 'noopener';
    row.appendChild(store);
    inner.appendChild(head); inner.appendChild(row);
    if (inApp) inner.appendChild(el('div', 'margin-top:6px;color:#6e6e73;font-size:12px;text-align:center', 'Không mở được? Chọn “Mở bằng trình duyệt” trong menu.'));
    bar.appendChild(inner);

    var spacer = el('div', '');
    spacer.setAttribute('aria-hidden', 'true');
    var mount = function () {
      if (w.location.pathname !== data.path) return;
      d.body.appendChild(spacer); d.body.appendChild(bar);
      spacer.style.height = bar.offsetHeight + 'px';
    };
    close.addEventListener('click', function () {
      bar.remove(); spacer.remove();
      try { w.localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
    });
    if (d.body) mount(); else d.addEventListener('DOMContentLoaded', mount);
  } catch (e) { /* gợi ý hỏng không được làm hỏng trang */ }
}`
