import '../env';

const { db } = await import('../db');

const run = db.transaction(() => {
  db.prepare('DELETE FROM service_requests').run();
  db.prepare('DELETE FROM payments').run();
  db.prepare('DELETE FROM order_items').run();
  db.prepare('DELETE FROM orders').run();
  db.prepare('UPDATE dishes SET sold_count = 0').run();
  db.prepare('UPDATE coupons SET used_count = 0').run();
  try {
    db.prepare("DELETE FROM sqlite_sequence WHERE name IN ('orders','order_items','payments','service_requests')").run();
  } catch {
    // 无自增序列表时忽略
  }
});

run();
console.log('已清空全部订单、支付与服务呼叫记录，并重置菜品销量与优惠券使用次数。');
console.log('账号、门店、菜单、桌台与优惠券配置均已保留，可正式开门营业。');
db.close();
