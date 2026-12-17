import type { Order, PublicStore } from '@shared/types';
import { api } from './api';
import { formatDateTime, money } from './format';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export async function printReceipt(order: Order, storeId: number, store?: PublicStore | null) {
  let info = store;
  if (!info) {
    const res = await api<{ store: PublicStore }>('/api/merchant/store', { storeId });
    info = res.store;
  }
  const win = window.open('', '_blank', 'width=420,height=680');
  if (!win) {
    throw new Error('浏览器阻止了打印窗口，请允许弹窗后重试');
  }
  const itemRows = order.items
    .map(
      (it) => `
      <div class="item">
        <div class="item-top">
          <span class="name">${esc(it.dishName)}</span>
          <span class="qty">×${it.quantity}</span>
          <span class="amt">${money(it.subtotalCents)}</span>
        </div>
        ${it.specText ? `<div class="sub">${esc(it.specText)}</div>` : ''}
        ${it.note ? `<div class="sub">备注：${esc(it.note)}</div>` : ''}
      </div>`,
    )
    .join('');

  const payLabel =
    order.paymentStatus === 'paid'
      ? `已收款 · ${order.paymentMethod === 'cash' ? '现金' : order.paymentMethod === 'card' ? '银行卡' : order.paymentMethod === 'wechat' ? '微信' : order.paymentMethod === 'alipay' ? '支付宝' : order.paymentMethod === 'pay_later' ? '餐后付款' : order.paymentMethod || ''}`
      : order.paymentStatus === 'refunded'
        ? '已退款'
        : '待收款';

  win.document.write(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>小票 ${esc(order.orderNo)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 14px 16px; width: 80mm; font-family: "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif; color: #111; font-size: 12px; line-height: 1.5; }
  h1 { margin: 0; text-align: center; font-size: 18px; letter-spacing: 2px; }
  .center { text-align: center; }
  .muted { color: #555; font-size: 11px; }
  .hr { border-top: 1px dashed #333; margin: 9px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  .big { font-size: 16px; font-weight: 700; }
  .item { margin-bottom: 6px; }
  .item-top { display: flex; gap: 6px; }
  .item-top .name { flex: 1; font-weight: 600; }
  .item-top .qty { width: 32px; text-align: center; }
  .item-top .amt { width: 64px; text-align: right; }
  .sub { margin-left: 2px; color: #444; font-size: 11px; }
  .badge { display: inline-block; border: 1px solid #333; padding: 0 6px; border-radius: 3px; font-size: 11px; }
  .footer { margin-top: 12px; text-align: center; font-size: 11px; color: #444; }
  @media print { body { width: auto; padding: 0 4mm; } }
</style>
</head>
<body>
  <h1>${esc(info.name)}</h1>
  <div class="center muted">${esc(info.tagline || '')}</div>
  <div class="center muted">${esc(info.address || '')}${info.phone ? ` · ${esc(info.phone)}` : ''}</div>
  <div class="hr"></div>
  <div class="row"><span>订单号</span><span>${esc(order.orderNo)}</span></div>
  <div class="row"><span>下单时间</span><span>${formatDateTime(order.createdAt)}</span></div>
  <div class="row"><span>就餐方式</span><span>${order.orderType === 'dine_in' ? `堂食 · ${esc(order.tableName)} 桌` : '到店自取'}${order.dinnerCount ? ` · ${order.dinnerCount}位` : ''}</span></div>
  ${order.customerName ? `<div class="row"><span>顾客</span><span>${esc(order.customerName)}</span></div>` : ''}
  ${order.note ? `<div class="row"><span>整单备注</span><span style="text-align:right;max-width:62%">${esc(order.note)}</span></div>` : ''}
  <div class="hr"></div>
  ${itemRows || '<div class="muted">（无菜品）</div>'}
  <div class="hr"></div>
  <div class="row"><span>商品小计</span><span>${money(order.subtotalCents)}</span></div>
  ${order.discountCents > 0 ? `<div class="row"><span>优惠 ${order.couponTitle ? `(${esc(order.couponTitle)})` : ''}</span><span>-${money(order.discountCents)}</span></div>` : ''}
  ${order.packingFeeCents > 0 ? `<div class="row"><span>打包费</span><span>${money(order.packingFeeCents)}</span></div>` : ''}
  <div class="row big" style="margin-top:6px"><span>合计</span><span>${money(order.totalCents)}</span></div>
  <div class="row" style="margin-top:6px"><span>收款状态</span><span class="badge">${esc(payLabel)}</span></div>
  ${order.paidAt ? `<div class="row muted"><span>收款时间</span><span>${formatDateTime(order.paidAt)}</span></div>` : ''}
  <div class="hr"></div>
  <div class="footer">${esc(info.receiptFooter || '谢谢惠顾，欢迎再次光临')}</div>
  <div class="footer" style="margin-top:4px">由 食刻 提供技术支持</div>
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 120); }; window.onafterprint = function(){ window.close(); };</script>
</body>
</html>`);
  win.document.close();
}
