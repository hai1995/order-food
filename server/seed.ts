import { db, nowIso, randomToken } from './db';
import { hashPassword } from './lib/password';
import { addDays, startOfDay } from './lib/helpers';
import { createOrder, payOrder, transitionOrder, CreateOrderInput } from './lib/orders';
import { loadMenu } from './lib/menu';

interface SpecBlueprint {
  name: string;
  required: boolean;
  multiple: boolean;
  options: { name: string; delta: number }[];
}

interface DishBlueprint {
  name: string;
  description: string;
  image: string;
  price: number;
  originalPrice?: number;
  tags: string[];
  stock?: number | null;
  specs?: SpecBlueprint[];
}

interface CategoryBlueprint {
  name: string;
  description: string;
  dishes: DishBlueprint[];
}

const MENU: CategoryBlueprint[] = [
  {
    name: '招牌必点',
    description: '慢火与烟火气',
    dishes: [
      {
        name: '正欣红烧肉',
        description: '五花肉慢火焖足两小时，冰糖炒色，入口即化，配一碗五常米饭最妥帖。',
        image: '/images/dish-hongshaorou.jpg',
        price: 58,
        originalPrice: 68,
        tags: ['招牌', '下饭'],
        specs: [
          { name: '份量', required: true, multiple: false, options: [{ name: '例份', delta: 0 }, { name: '大份', delta: 18 }] },
          { name: '加料', required: false, multiple: true, options: [{ name: '卤蛋', delta: 3 }, { name: '豆干', delta: 2 }] },
        ],
      },
      {
        name: '招牌酸菜鱼',
        description: '现杀黑鱼片滑嫩无刺，老坛酸菜慢熬汤底，酸香开胃，连汤都想喝两碗。',
        image: '/images/dish-suancaiyu.jpg',
        price: 78,
        tags: ['招牌', '微辣'],
        specs: [
          { name: '辣度', required: true, multiple: false, options: [{ name: '微辣', delta: 0 }, { name: '中辣', delta: 0 }, { name: '特辣', delta: 0 }] },
          { name: '加料', required: false, multiple: true, options: [{ name: '宽粉', delta: 5 }, { name: '豆芽', delta: 3 }] },
        ],
      },
      {
        name: '宫保鸡丁',
        description: '鸡腿肉丁大火爆炒，荔枝口酸甜微辣，花生米酥脆，经典下饭菜。',
        image: '/images/dish-gongbao.jpg',
        price: 42,
        tags: ['热卖', '微辣'],
        specs: [
          { name: '辣度', required: true, multiple: false, options: [{ name: '不辣', delta: 0 }, { name: '微辣', delta: 0 }, { name: '中辣', delta: 0 }] },
          { name: '加料', required: false, multiple: true, options: [{ name: '花生米', delta: 2 }, { name: '鸡丁加量', delta: 10 }] },
        ],
      },
      {
        name: '蒜蓉粉丝虾',
        description: '鲜虾开背铺在龙口粉丝上，金银蒜蓉蒸出鲜甜，每一口都是海的滋味。',
        image: '/images/dish-xiar.jpg',
        price: 68,
        tags: ['招牌', '鲜甜'],
        specs: [
          { name: '份量', required: true, multiple: false, options: [{ name: '标准份', delta: 0 }, { name: '加量份', delta: 26 }] },
        ],
      },
    ],
  },
  {
    name: '现炒热菜',
    description: '猛火现炒才够香',
    dishes: [
      {
        name: '小炒黄牛肉',
        description: '湘西风味小炒，黄牛肉急火快炒锁住肉汁，青红椒点缀，香辣过瘾。',
        image: '/images/dish-niurou.jpg',
        price: 52,
        tags: ['下饭', '微辣'],
        specs: [
          { name: '辣度', required: true, multiple: false, options: [{ name: '微辣', delta: 0 }, { name: '中辣', delta: 0 }, { name: '特辣', delta: 0 }] },
        ],
      },
      {
        name: '干锅花菜',
        description: '有机花菜煸至微焦，五花肉片增香，锅气十足，越吃越香。',
        image: '/images/dish-huacai.jpg',
        price: 32,
        tags: ['锅气', '微辣'],
        specs: [
          { name: '辣度', required: true, multiple: false, options: [{ name: '微辣', delta: 0 }, { name: '中辣', delta: 0 }] },
          { name: '加料', required: false, multiple: true, options: [{ name: '五花肉加量', delta: 6 }] },
        ],
      },
      {
        name: '番茄炒蛋',
        description: '自然熟番茄炒出沙，土鸡蛋嫩滑，酸甜浓郁，小朋友的最爱。',
        image: '/images/dish-fanqiechaodan.jpg',
        price: 26,
        tags: ['家常', '不辣'],
      },
      {
        name: '清炒时蔬',
        description: '每日清晨到店的新鲜时令青菜，蒜香清炒，爽脆解腻。',
        image: '/images/dish-shishu.jpg',
        price: 22,
        tags: ['清爽', '素食'],
        specs: [
          { name: '做法', required: true, multiple: false, options: [{ name: '清炒', delta: 0 }, { name: '蒜蓉', delta: 0 }] },
        ],
      },
    ],
  },
  {
    name: '凉菜小食',
    description: '开胃小菜与手作点心',
    dishes: [
      {
        name: '手拍黄瓜',
        description: '现拍现拌，蒜香醋香裹着脆嫩黄瓜，清爽开胃。',
        image: '/images/dish-huanggua.jpg',
        price: 16,
        tags: ['清爽', '现拌'],
        specs: [
          { name: '口味', required: true, multiple: false, options: [{ name: '不辣', delta: 0 }, { name: '微辣', delta: 0 }] },
        ],
      },
      {
        name: '口水鸡',
        description: '三黄鸡浸熟冰镇，皮爽肉嫩，淋上自熬红油与花生碎，麻辣鲜香。',
        image: '/images/dish-koushuiji.jpg',
        price: 32,
        tags: ['招牌凉菜', '微辣'],
        specs: [
          { name: '辣度', required: true, multiple: false, options: [{ name: '微辣', delta: 0 }, { name: '中辣', delta: 0 }] },
        ],
      },
      {
        name: '红糖糍粑',
        description: '手工糯米糍粑炸至外脆里糯，淋上古法红糖浆与黄豆粉，甜而不腻。',
        image: '/images/dish-ciba.jpg',
        price: 22,
        tags: ['手作', '甜口'],
      },
    ],
  },
  {
    name: '主食汤羹',
    description: '一餐的踏实落点',
    dishes: [
      {
        name: '五常米饭',
        description: '当季五常稻花香米，现蒸现售，米香浓郁，粒粒分明。',
        image: '/images/dish-rice.jpg',
        price: 3,
        tags: ['必点'],
      },
      {
        name: '招牌蛋炒饭',
        description: '隔夜米饭与土鸡蛋大火翻炒，粒粒裹蛋香，配一勺红烧肉汁更绝。',
        image: '/images/dish-chaofan.jpg',
        price: 18,
        tags: ['现炒', '人气'],
        specs: [
          { name: '加料', required: false, multiple: true, options: [{ name: '火腿肠', delta: 3 }, { name: '煎蛋', delta: 2 }] },
        ],
      },
      {
        name: '番茄蛋花汤',
        description: '新鲜番茄与蛋花同煮，汤色红亮，酸甜暖胃。',
        image: '/images/dish-tang.jpg',
        price: 18,
        tags: ['暖胃'],
      },
    ],
  },
  {
    name: '饮品甜点',
    description: '解腻与收尾的甜',
    dishes: [
      {
        name: '冰镇酸梅汤',
        description: '乌梅、山楂、陈皮慢熬六小时，冰镇后酸甜生津，解腻一流。',
        image: '/images/drink-suanmeitang.jpg',
        price: 10,
        tags: ['解腻', '自熬'],
        specs: [
          { name: '温度', required: true, multiple: false, options: [{ name: '冰镇', delta: 0 }, { name: '常温', delta: 0 }] },
        ],
      },
      {
        name: '茉莉花茶',
        description: '广西横县茉莉窨制，花香清雅，可续壶。',
        image: '/images/drink-jasmine.jpg',
        price: 8,
        tags: ['可续壶'],
        specs: [
          { name: '温度', required: true, multiple: false, options: [{ name: '热饮', delta: 0 }, { name: '常温', delta: 0 }] },
        ],
      },
      {
        name: '杨枝甘露',
        description: '当季芒果打底，搭配红柚粒、西米与椰浆，清甜不腻。',
        image: '/images/dessert-yangzhi.jpg',
        price: 18,
        tags: ['人气甜品'],
        specs: [
          { name: '加料', required: false, multiple: true, options: [{ name: '西米加量', delta: 2 }] },
        ],
      },
    ],
  },
];

function insertStoreMenu(storeId: number) {
  const insertCat = db.prepare('INSERT INTO categories (store_id, name, description, sort, active) VALUES (?, ?, ?, ?, 1)');
  const insertDish = db.prepare(
    `INSERT INTO dishes (store_id, category_id, name, description, image, price_cents, original_price_cents, stock, sold_count, status, tags, sort, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, 'on', ?, ?, ?, ?)`,
  );
  const insertGroup = db.prepare('INSERT INTO dish_spec_groups (dish_id, name, required, multiple, sort) VALUES (?, ?, ?, ?, ?)');
  const insertOption = db.prepare('INSERT INTO dish_spec_options (group_id, name, price_delta_cents, sort) VALUES (?, ?, ?, ?)');
  const now = nowIso();
  MENU.forEach((cat, ci) => {
    const catId = Number(insertCat.run(storeId, cat.name, cat.description, ci).lastInsertRowid);
    cat.dishes.forEach((dish, di) => {
      const dishId = Number(
        insertDish.run(
          storeId,
          catId,
          dish.name,
          dish.description,
          dish.image,
          Math.round(dish.price * 100),
          dish.originalPrice ? Math.round(dish.originalPrice * 100) : null,
          JSON.stringify(dish.tags),
          (ci + 1) * 100 + di,
          now,
          now,
        ).lastInsertRowid,
      );
      (dish.specs || []).forEach((group, gi) => {
        const gid = Number(insertGroup.run(dishId, group.name, group.required ? 1 : 0, group.multiple ? 1 : 0, gi).lastInsertRowid);
        group.options.forEach((opt, oi) => {
          insertOption.run(gid, opt.name, Math.round(opt.delta * 100), oi);
        });
      });
    });
  });
}

function makeRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pick<T>(rng: () => number, arr: T[]): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function randomSpecInfo(dish: { specGroups: { required: boolean; multiple: boolean; options: { id: number }[] }[] }, rng: () => number): number[] {
  const ids: number[] = [];
  for (const g of dish.specGroups) {
    if (!g.options.length) continue;
    if (g.required) {
      ids.push(pick(rng, g.options).id);
    } else if (rng() < 0.35) {
      ids.push(pick(rng, g.options).id);
    }
  }
  return ids;
}

const NAMES = ['王女士', '李先生', '小周', '陈同学', '刘阿姨', '张先生', '周小姐', '吴先生', '赵女士', '孙同学'];
const NOTES = ['少油少盐，谢谢', '不吃香菜', '米饭多加一份', '麻烦先上小朋友的饭', '微辣即可', ''];
const PAY_METHODS = ['wechat', 'wechat', 'wechat', 'alipay', 'alipay', 'cash', 'card'];

function createSeedOrder(
  storeId: number,
  tableIds: number[],
  rng: () => number,
  at: Date,
  options: { couponChance?: number; customer?: string } = {},
): { orderId: number; totalCents: number } | null {
  const menu = loadMenu(storeId, false);
  const dishes = menu.dishes.filter((d) => d.available);
  if (!dishes.length) return null;
  const count = 1 + Math.floor(rng() * 4);
  const picked: { dishId: number; quantity: number; optionIds: number[] }[] = [];
  const used = new Set<number>();
  for (let i = 0; i < count; i++) {
    const dish = pick(rng, dishes);
    if (used.has(dish.id)) continue;
    used.add(dish.id);
    picked.push({
      dishId: dish.id,
      quantity: rng() < 0.75 ? 1 : 2,
      optionIds: randomSpecInfo(dish, rng),
    });
  }
  if (!picked.length) return null;
  const orderType = rng() < 0.68 ? 'dine_in' : 'takeaway';
  const itemsSubtotal = picked.reduce((sum, p) => {
    const dish = dishes.find((d) => d.id === p.dishId)!;
    const delta = p.optionIds.reduce((s, oid) => {
      for (const g of dish.specGroups) {
        const opt = g.options.find((o) => o.id === oid);
        if (opt) return s + opt.priceDeltaCents;
      }
      return s;
    }, 0);
    return sum + (dish.priceCents + delta) * p.quantity;
  }, 0);
  let couponCode: string | undefined;
  if (rng() < (options.couponChance ?? 0.22)) {
    if (itemsSubtotal >= 8000 && rng() < 0.5) couponCode = 'JINRI88';
    else if (itemsSubtotal >= 5000) couponCode = 'ZHENGXIN5';
  }
  try {
    const input: CreateOrderInput = {
      storeId,
      tableId: orderType === 'dine_in' ? pick(rng, tableIds) : null,
      orderType,
      items: picked,
      couponCode,
      note: rng() < 0.45 ? pick(rng, NOTES) : '',
      customerName: orderType === 'takeaway' ? pick(rng, NAMES) : '',
      dinnerCount: orderType === 'dine_in' ? 2 + Math.floor(rng() * 4) : null,
      source: 'customer',
      paymentMode: 'online',
      createdAt: at.toISOString(),
    };
    const order = createOrder(input);
    return { orderId: order.id, totalCents: order.totalCents };
  } catch {
    return null;
  }
}

function seedHistoryForStore(
  storeId: number,
  tableIds: number[],
  rng: () => number,
  daysBack: number,
  perDayMin: number,
  perDayMax: number,
) {
  const today = startOfDay();
  for (let d = daysBack; d >= 1; d--) {
    const day = addDays(today, -d);
    const count = perDayMin + Math.floor(rng() * (perDayMax - perDayMin + 1));
    for (let i = 0; i < count; i++) {
      const hour = 11 + Math.floor(rng() * 9.5);
      const minute = Math.floor(rng() * 60);
      const t = new Date(day);
      t.setHours(hour, minute, 0, 0);
      // 错开同一时间的订单号，避免同分钟并发问题（本方法为串行）
      const created = createSeedOrder(storeId, tableIds, rng, t, { customer: pick(rng, NAMES) });
      if (!created) continue;
      const method = pick(rng, PAY_METHODS);
      const paid = payOrder(created.orderId, method, null, new Date(t.getTime() + 60 * 1000).toISOString());
      if (paid.status === 'pending') {
        transitionOrder(created.orderId, 'preparing', { at: new Date(t.getTime() + 2 * 60 * 1000).toISOString() });
      }
      transitionOrder(created.orderId, 'ready', { at: new Date(t.getTime() + 13 * 60 * 1000).toISOString() });
      transitionOrder(created.orderId, 'completed', { at: new Date(t.getTime() + 19 * 60 * 1000).toISOString() });
    }
  }
}

function seedTodayCompleted(storeId: number, tableIds: number[], rng: () => number, count: number) {
  const now = Date.now();
  const dayStart = startOfDay().getTime();
  const windowStart = Math.max(dayStart, now - 6 * 3600 * 1000);
  const windowEnd = Math.max(windowStart + 60000, now - 15 * 60 * 1000);
  for (let i = 0; i < count; i++) {
    const t = new Date(windowStart + rng() * (windowEnd - windowStart));
    const created = createSeedOrder(storeId, tableIds, rng, t);
    if (!created) continue;
    const method = rng() < 0.75 ? (rng() < 0.6 ? 'wechat' : 'alipay') : pick(rng, ['cash', 'card']);
    const paid = payOrder(created.orderId, method, null, new Date(t.getTime() + 60000).toISOString());
    if (paid.status === 'pending') {
      transitionOrder(created.orderId, 'preparing', { at: new Date(t.getTime() + 120000).toISOString() });
    }
    transitionOrder(created.orderId, 'ready', { at: new Date(t.getTime() + 13 * 60000).toISOString() });
    transitionOrder(created.orderId, 'completed', { at: new Date(t.getTime() + 19 * 60000).toISOString() });
  }
}

function seedStore1ActiveOrders(storeId: number, tableIds: number[], rng: () => number) {
  const now = Date.now();
  const cashierId = ((db.prepare("SELECT id FROM users WHERE username = 'cashier'").get() as any)?.id ?? null) as number | null;
  const menu = loadMenu(storeId, false);
  const byName = new Map(menu.dishes.map((d) => [d.name, d]));

  function itemsFor(names: [string, number][]): { dishId: number; quantity: number; optionIds: number[]; note?: string }[] {
    return names.map(([name, qty]) => {
      const dish = byName.get(name);
      if (!dish) throw new Error(`missing dish ${name}`);
      const optionIds: number[] = [];
      for (const g of dish.specGroups) {
        if (!g.options.length) continue;
        if (g.required || name === '正欣红烧肉') {
          if (name === '正欣红烧肉' && g.name === '份量') optionIds.push(g.options[0].id);
          else if (name === '正欣红烧肉' && g.name === '加料') {
            // 加料选卤蛋，展示多选规格
            const opt = g.options.find((o) => o.name === '卤蛋');
            if (opt) optionIds.push(opt.id);
          } else if (!g.required) continue;
          else optionIds.push(g.options[0].id);
        }
      }
      return { dishId: dish.id, quantity: qty, optionIds };
    });
  }

  // 1) 待接单桌台 A03
  const t1 = new Date(now - 3 * 60 * 1000);
  createOrder({
    storeId,
    tableId: tableIds[2],
    orderType: 'dine_in',
    items: itemsFor([['正欣红烧肉', 1], ['清炒时蔬', 1], ['五常米饭', 2]]),
    note: '米饭先上，谢谢',
    dinnerCount: 2,
    source: 'customer',
    paymentMode: 'pay_later',
    createdAt: t1.toISOString(),
  });

  // 2) 制作中桌台 A05
  const t2 = new Date(now - 12 * 60 * 1000);
  const o2 = createOrder({
    storeId,
    tableId: tableIds[4],
    orderType: 'dine_in',
    items: itemsFor([['招牌酸菜鱼', 1], ['手拍黄瓜', 1], ['五常米饭', 2]]),
    dinnerCount: 2,
    source: 'customer',
    paymentMode: 'pay_later',
    createdAt: t2.toISOString(),
  });
  transitionOrder(o2.id, 'preparing', { at: new Date(now - 10 * 60 * 1000).toISOString() });

  // 3) 待上菜桌台 A06（已在线支付）
  const t3 = new Date(now - 22 * 60 * 1000);
  const o3 = createOrder({
    storeId,
    tableId: tableIds[5],
    orderType: 'dine_in',
    items: itemsFor([['宫保鸡丁', 1], ['蒜蓉粉丝虾', 1], ['番茄蛋花汤', 1], ['五常米饭', 3]]),
    dinnerCount: 3,
    source: 'customer',
    paymentMode: 'online',
    createdAt: t3.toISOString(),
  });
  payOrder(o3.id, 'wechat', null, new Date(now - 21 * 60 * 1000).toISOString());
  transitionOrder(o3.id, 'preparing', { at: new Date(now - 19 * 60 * 1000).toISOString() });
  transitionOrder(o3.id, 'ready', { at: new Date(now - 4 * 60 * 1000).toISOString() });

  // 4) 已出餐待结账桌台 A02（餐后付款）
  const t4 = new Date(now - 58 * 60 * 1000);
  const o4 = createOrder({
    storeId,
    tableId: tableIds[1],
    orderType: 'dine_in',
    items: itemsFor([['小炒黄牛肉', 1], ['干锅花菜', 1], ['番茄炒蛋', 1], ['五常米饭', 2]]),
    dinnerCount: 4,
    source: 'customer',
    paymentMode: 'pay_later',
    createdAt: t4.toISOString(),
  });
  transitionOrder(o4.id, 'preparing', { at: new Date(now - 56 * 60 * 1000).toISOString() });
  transitionOrder(o4.id, 'ready', { at: new Date(now - 43 * 60 * 1000).toISOString() });
  transitionOrder(o4.id, 'completed', { at: new Date(now - 38 * 60 * 1000).toISOString() });

  // 5) 已完成已支付桌台 A04（台桌自动空闲）
  const t5 = new Date(now - 75 * 60 * 1000);
  const o5 = createOrder({
    storeId,
    tableId: tableIds[3],
    orderType: 'dine_in',
    items: itemsFor([['招牌酸菜鱼', 1], ['红糖糍粑', 1], ['冰镇酸梅汤', 2], ['五常米饭', 2]]),
    dinnerCount: 2,
    source: 'customer',
    paymentMode: 'online',
    createdAt: t5.toISOString(),
  });
  payOrder(o5.id, 'alipay', null, new Date(now - 74 * 60 * 1000).toISOString());
  transitionOrder(o5.id, 'preparing', { at: new Date(now - 72 * 60 * 1000).toISOString() });
  transitionOrder(o5.id, 'ready', { at: new Date(now - 59 * 60 * 1000).toISOString() });
  transitionOrder(o5.id, 'completed', { at: new Date(now - 54 * 60 * 1000).toISOString() });

  // 6) 待支付线上订单（打包自取）
  const t6 = new Date(now - 2 * 60 * 1000);
  createOrder({
    storeId,
    tableId: null,
    orderType: 'takeaway',
    items: itemsFor([['招牌蛋炒饭', 1], ['冰镇酸梅汤', 1]]),
    customerName: '线上顾客',
    source: 'customer',
    paymentMode: 'online',
    createdAt: t6.toISOString(),
  });

  // 服务呼叫
  const insertReq = db.prepare(
    `INSERT INTO service_requests (store_id, table_id, table_name, type, note, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
  );
  insertReq.run(storeId, tableIds[2], 'A03', 'waiter', '需要一份儿童餐具', new Date(now - 2 * 60 * 1000).toISOString());
  insertReq.run(storeId, tableIds[5], 'A06', 'water', '', new Date(now - 5 * 60 * 1000).toISOString());
  db.prepare(
    `INSERT INTO service_requests (store_id, table_id, table_name, type, note, status, created_at, handled_at, handled_by)
     VALUES (?, ?, ?, 'utensils', '加一双筷子', 'handled', ?, ?, ?)`,
  ).run(
    storeId,
    tableIds[3],
    'A04',
    new Date(now - 40 * 60 * 1000).toISOString(),
    new Date(now - 36 * 60 * 1000).toISOString(),
    cashierId,
  );
}

export function seedDatabase() {
  const usersCount = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as any).c;
  if (usersCount > 0) return;

  console.log('[seed] 正在初始化演示数据...');
  const now = nowIso();
  const insertUser = db.prepare('INSERT INTO users (username, password_hash, display_name, active, created_at) VALUES (?, ?, ?, 1, ?)');
  const adminId = Number(insertUser.run('admin', hashPassword('admin123'), '韩老板', now).lastInsertRowid);
  const managerId = Number(insertUser.run('manager', hashPassword('123456'), '林店长', now).lastInsertRowid);
  const cashierId = Number(insertUser.run('cashier', hashPassword('123456'), '小满', now).lastInsertRowid);
  const kitchenId = Number(insertUser.run('kitchen', hashPassword('123456'), '阿灶', now).lastInsertRowid);

  const insertStore = db.prepare(
    `INSERT INTO stores (name, slug, tagline, description, phone, address, logo, cover, notice, open_time, close_time, status, auto_accept, allow_pay_later, packing_fee_cents, receipt_footer, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, 200, ?, ?)`,
  );

  const store1Id = Number(
    insertStore.run(
      '正欣餐饮 · 中山路店',
      'zhengxin-zhongshan',
      '现炒家常菜 · 一餐烟火气',
      '开在梧桐里的小馆子，坚持每日采买、现点现炒。招牌红烧肉慢火两小时，酸菜鱼现杀现片，愿你在这里吃到像家一样的一餐。',
      '021-5558 1026',
      '中山路 88 号 · 梧桐里 1 层',
      '',
      '/images/store-cover.jpg',
      '本店现点现炒，出餐约 15 分钟。米饭可免费续，忌口请在下单时备注～',
      '10:00',
      '22:00',
      0,
      1,
      '谢谢惠顾，欢迎常来吃饭。',
      now,
    ).lastInsertRowid,
  );
  const store2Id = Number(
    insertStore.run(
      '正欣餐饮 · 滨江店',
      'zhengxin-binjiang',
      '江畔小馆 · 四季家常味',
      '滨江边的第二家正欣，落地窗外就是江景。菜单与中山路店一致，晚市建议提前扫码点单减少等待。',
      '021-5558 2088',
      '滨江大道 168 号 · 江畔里 2 层',
      '',
      '/images/store-cover.jpg',
      '晚市 17:30 后用餐高峰，出餐约 20 分钟，感谢耐心等待。',
      '11:00',
      '22:30',
      1,
      1,
      '一餐一饭，皆是心意。',
      now,
    ).lastInsertRowid,
  );

  const insertStaff = db.prepare('INSERT INTO store_staff (store_id, user_id, role, created_at) VALUES (?, ?, ?, ?)');
  insertStaff.run(store1Id, adminId, 'owner', now);
  insertStaff.run(store2Id, adminId, 'owner', now);
  insertStaff.run(store1Id, managerId, 'manager', now);
  insertStaff.run(store1Id, cashierId, 'cashier', now);
  insertStaff.run(store1Id, kitchenId, 'kitchen', now);

  const insertTable = db.prepare(
    'INSERT INTO tables (store_id, name, capacity, area, qr_token, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const tableDefs1 = [
    ['A01', 2, '大厅'], ['A02', 3, '大厅'], ['A03', 4, '大厅'], ['A04', 4, '大厅'], ['A05', 4, '大厅'],
    ['A06', 6, '大厅'], ['A07', 6, '大厅'], ['B01', 8, '包间'], ['B02', 8, '包间'], ['B03', 10, '包间'],
  ];
  const tableDefs2 = [
    ['A01', 2, '窗边'], ['A02', 2, '窗边'], ['A03', 4, '窗边'], ['A04', 4, '大厅'], ['A05', 4, '大厅'],
    ['A06', 6, '大厅'], ['B01', 8, '江景包间'], ['B02', 10, '江景包间'],
  ];
  const tableIds1: number[] = [];
  tableDefs1.forEach(([name, cap, area], i) => {
    const id = Number(insertTable.run(store1Id, name, cap, area, randomToken(9), i, now).lastInsertRowid);
    tableIds1.push(id);
  });
  const tableIds2: number[] = [];
  tableDefs2.forEach(([name, cap, area], i) => {
    const id = Number(insertTable.run(store2Id, name, cap, area, randomToken(9), i, now).lastInsertRowid);
    tableIds2.push(id);
  });

  insertStoreMenu(store1Id);
  insertStoreMenu(store2Id);

  const insertCoupon = db.prepare(
    `INSERT INTO coupons (store_id, code, title, description, type, value, min_spend_cents, max_discount_cents, total, used_count, active, starts_at, ends_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, NULL, ?)`,
  );
  for (const storeId of [store1Id, store2Id]) {
    insertCoupon.run(storeId, 'ZHENGXIN5', '新客立减 5 元', '满 50 元可用，不与其他优惠叠加', 'fixed', 500, 5000, null, 200, 1, now);
    insertCoupon.run(storeId, 'JINRI88', '招牌 8.8 折', '满 80 元可用，最高减 20 元', 'rate', 8.8, 8000, 2000, 100, 1, now);
    insertCoupon.run(storeId, 'MAN100', '满 100 减 12', '满 100 元立减 12 元', 'fixed', 1200, 10000, null, null, 1, now);
    insertCoupon.run(storeId, 'WEEKEND8', '周末满 60 减 8', '暂未启用的活动券', 'fixed', 800, 6000, null, 80, 0, now);
  }

  const rng = makeRng(20261217);
  // 历史订单：6 天 + 今日已完成
  seedHistoryForStore(store1Id, tableIds1, rng, 6, 9, 15);
  seedTodayCompleted(store1Id, tableIds1, rng, 9);
  seedStore1ActiveOrders(store1Id, tableIds1, rng);

  const rng2 = makeRng(88990011);
  seedHistoryForStore(store2Id, tableIds2, rng2, 6, 3, 6);
  seedTodayCompleted(store2Id, tableIds2, rng2, 3);

  // 滨江店一条自动接单中的订单
  {
    const menu = loadMenu(store2Id, false);
    const dish = menu.dishes.find((d) => d.name === '正欣红烧肉') || menu.dishes[0];
    const optionIds = dish.specGroups.flatMap((g) => (g.required ? [g.options[0]?.id] : [])).filter(Boolean) as number[];
    createOrder({
      storeId: store2Id,
      tableId: tableIds2[2],
      orderType: 'dine_in',
      items: [{ dishId: dish.id, quantity: 1, optionIds }, { dishId: menu.dishes.find((d) => d.name === '五常米饭')!.id, quantity: 2 }],
      dinnerCount: 2,
      source: 'customer',
      paymentMode: 'pay_later',
      createdAt: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    });
  }

  // 库存演示：手拍黄瓜售罄，蒜蓉粉丝虾仅剩 5 份
  db.prepare("UPDATE dishes SET stock = 0 WHERE store_id = ? AND name = '手拍黄瓜'").run(store1Id);
  db.prepare("UPDATE dishes SET stock = 5 WHERE store_id = ? AND name = '蒜蓉粉丝虾'").run(store1Id);
  db.prepare("UPDATE dishes SET stock = 6 WHERE store_id = ? AND name = '蒜蓉粉丝虾'").run(store2Id);

  // 种子阶段不改动库存，结束后避免历史销量把库存扣成负数：把 stock 重新校准
  console.log('[seed] 演示数据初始化完成。');
}
