import { Router } from 'express';
import { db } from '../../db';
import { h } from '../../lib/http';
import { AppError } from '../../lib/errors';
import { addDays, endOfDay, mapRequest, startOfDay, todayRange } from '../../lib/helpers';
import { listOrders, expireStalePendingPayments } from '../../lib/orders';
import { getTablesWithState } from '../../lib/tables';
import {
  buildHourly,
  buildPaymentMix,
  buildTopDishes,
  buildTrend,
  buildTypeMix,
  fetchPayments,
  fetchSalesOrders,
} from '../../lib/analytics';

const router = Router();

router.get(
  '/overview',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    expireStalePendingPayments(storeId);
    const now = new Date();
    const { start, end } = todayRange();
    const start7 = startOfDay(addDays(now, -6)).toISOString();

    const paymentsToday = fetchPayments(storeId, start, end);
    const salesToday = fetchSalesOrders(storeId, start, end);
    const payments7 = fetchPayments(storeId, start7, end);
    const sales7 = fetchSalesOrders(storeId, start7, end);

    const revenueCents = paymentsToday.reduce((s, p) => s + p.amount_cents, 0);
    const refundCents = Math.abs(paymentsToday.filter((p) => p.type === 'refund').reduce((s, p) => s + p.amount_cents, 0));
    const salesTotal = salesToday.reduce((s, o) => s + o.total_cents, 0);
    const orderCount = salesToday.length;
    const avgTicketCents = orderCount ? Math.round(salesTotal / orderCount) : 0;

    const counts = db
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN status = 'preparing' THEN 1 ELSE 0 END) AS preparing,
          SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) AS ready
         FROM orders WHERE store_id = ?`,
      )
      .get(storeId) as any;
    const unpaid = db
      .prepare(
        `SELECT COALESCE(SUM(total_cents), 0) AS s FROM orders
         WHERE store_id = ? AND payment_status = 'unpaid'
           AND status IN ('pending', 'preparing', 'ready', 'completed')`,
      )
      .get(storeId) as any;

    const tables = getTablesWithState(storeId);
    const requestRows = db
      .prepare(
        `SELECT r.*, o.order_no FROM service_requests r
         LEFT JOIN orders o ON o.id = r.order_id
         WHERE r.store_id = ? AND r.status = 'pending'
         ORDER BY r.created_at DESC LIMIT 20`,
      )
      .all(storeId) as any[];

    res.json({
      today: {
        revenueCents,
        orderCount,
        avgTicketCents,
        pendingCount: Number(counts.pending || 0),
        preparingCount: Number(counts.preparing || 0),
        readyCount: Number(counts.ready || 0),
        unpaidCents: Number(unpaid.s || 0),
        refundCents,
        diningTableCount: tables.filter((t) => t.state !== 'idle').length,
        totalTables: tables.length,
      },
      trend: buildTrend(addDays(startOfDay(now), -6), 7, payments7, sales7),
      recentOrders: listOrders(storeId, { limit: 6 }),
      topDishes: buildTopDishes(storeId, start, end, 5),
      tables,
      pendingRequests: requestRows.map(mapRequest),
      paymentMix: buildPaymentMix(paymentsToday),
    });
  }),
);

router.get(
  '/reports',
  h((req, res) => {
    const storeId = req.auth!.storeId;
    const now = new Date();
    let range = String(req.query.range || '7d');
    let days = 7;
    let startDate = startOfDay(addDays(now, -6));
    let endDate = endOfDay(now);

    if (range === 'today') {
      days = 1;
      startDate = startOfDay(now);
      endDate = endOfDay(now);
    } else if (range === '30d') {
      days = 30;
      startDate = startOfDay(addDays(now, -29));
      endDate = endOfDay(now);
    } else if (range === 'custom') {
      const fromStr = String(req.query.from || '');
      const toStr = String(req.query.to || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromStr) || !/^\d{4}-\d{2}-\d{2}$/.test(toStr)) {
        throw new AppError('日期格式不正确，应为 YYYY-MM-DD');
      }
      const fromD = new Date(`${fromStr}T00:00:00`);
      const toD = new Date(`${toStr}T23:59:59.999`);
      if (Number.isNaN(fromD.getTime()) || Number.isNaN(toD.getTime()) || fromD > toD) {
        throw new AppError('日期范围不正确');
      }
      const diffDays = Math.floor((startOfDay(toD).getTime() - startOfDay(fromD).getTime()) / 86400000) + 1;
      if (diffDays > 92) throw new AppError('自定义范围最多支持 92 天');
      days = diffDays;
      startDate = fromD;
      endDate = toD;
      range = 'custom';
    } else {
      range = '7d';
    }

    const fromIso = startDate.toISOString();
    const toIso = endDate.toISOString();
    const payments = fetchPayments(storeId, fromIso, toIso);
    const salesOrders = fetchSalesOrders(storeId, fromIso, toIso);

    const revenueCents = payments.reduce((s, p) => s + p.amount_cents, 0);
    const refundCents = Math.abs(payments.filter((p) => p.type === 'refund').reduce((s, p) => s + p.amount_cents, 0));
    const orderCount = salesOrders.length;
    const totalSales = salesOrders.reduce((s, o) => s + o.total_cents, 0);
    const discountCents = salesOrders.reduce((s, o) => s + o.discount_cents, 0);
    const unpaid = db
      .prepare(
        `SELECT COALESCE(SUM(total_cents), 0) AS s FROM orders
         WHERE store_id = ? AND created_at >= ? AND created_at <= ?
           AND payment_status = 'unpaid'
           AND status IN ('pending', 'preparing', 'ready', 'completed')`,
      )
      .get(storeId, fromIso, toIso) as any;

    res.json({
      range,
      from: fromIso,
      to: toIso,
      summary: {
        revenueCents,
        orderCount,
        avgTicketCents: orderCount ? Math.round(totalSales / orderCount) : 0,
        discountCents,
        refundCents,
        unpaidCents: Number(unpaid.s || 0),
      },
      trend: buildTrend(startDate, days, payments, salesOrders),
      hourly: buildHourly(payments, salesOrders),
      topDishes: buildTopDishes(storeId, fromIso, toIso, 8),
      paymentMix: buildPaymentMix(payments),
      typeMix: buildTypeMix(salesOrders),
    });
  }),
);

export default router;
