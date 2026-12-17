export type Role = 'owner' | 'manager' | 'cashier' | 'kitchen';

export const ROLE_LABEL: Record<Role, string> = {
  owner: '老板',
  manager: '店长',
  cashier: '收银员',
  kitchen: '后厨',
};

export type OrderStatus =
  | 'pending_payment'
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled';

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: '待支付',
  pending: '待接单',
  preparing: '制作中',
  ready: '待上菜',
  completed: '已完成',
  cancelled: '已取消',
};

export type PaymentMethod = 'wechat' | 'alipay' | 'cash' | 'card' | 'pay_later';

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  wechat: '微信支付',
  alipay: '支付宝',
  cash: '现金',
  card: '银行卡',
  pay_later: '餐后付款',
};

export interface Membership {
  storeId: number;
  storeName: string;
  slug: string;
  role: Role;
  cover: string | null;
  address: string;
  status: 'open' | 'closed';
}

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  memberships: Membership[];
}

export interface PublicStore {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  phone: string;
  address: string;
  logo: string;
  cover: string;
  notice: string;
  openTime: string;
  closeTime: string;
  status: 'open' | 'closed';
  isOpen: boolean;
  allowPayLater: boolean;
  packingFeeCents: number;
  autoAccept?: boolean;
  receiptFooter?: string;
}

export interface StoreSummary extends PublicStore {
  tableCount: number;
  tableToken: string | null;
  todayOrders?: number;
}

export interface SpecOption {
  id: number;
  name: string;
  priceDeltaCents: number;
  sort: number;
}

export interface SpecGroup {
  id: number;
  name: string;
  required: boolean;
  multiple: boolean;
  sort: number;
  options: SpecOption[];
}

export interface Dish {
  id: number;
  categoryId: number | null;
  name: string;
  description: string;
  image: string;
  priceCents: number;
  originalPriceCents: number | null;
  stock: number | null;
  soldCount: number;
  status: 'on' | 'off';
  tags: string[];
  sort: number;
  available: boolean;
  specGroups: SpecGroup[];
}

export interface Category {
  id: number;
  name: string;
  description: string;
  sort: number;
  active: boolean;
  dishCount?: number;
}

export interface Coupon {
  id: number;
  code: string;
  title: string;
  description: string;
  type: 'fixed' | 'rate';
  value: number;
  minSpendCents: number;
  maxDiscountCents: number | null;
  total: number | null;
  usedCount: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
  status?: 'available' | 'used_up' | 'expired' | 'disabled' | 'upcoming';
}

export interface TableInfo {
  id: number;
  name: string;
  capacity: number;
  area: string;
  qrToken: string;
  sort: number;
  state?: 'idle' | 'dining' | 'billing';
  activeOrderCount?: number;
  activeTotalCents?: number;
  unpaidCents?: number;
}

export interface SelectedOption {
  groupId: number;
  groupName: string;
  optionId: number;
  optionName: string;
  priceDeltaCents: number;
}

export interface OrderItem {
  id: number;
  dishId: number | null;
  dishName: string;
  image: string;
  unitPriceCents: number;
  quantity: number;
  specText: string;
  options: SelectedOption[];
  note: string;
  subtotalCents: number;
}

export interface Payment {
  id: number;
  amountCents: number;
  method: string;
  type: 'payment' | 'refund';
  transactionNo: string;
  note: string;
  operatorName?: string;
  createdAt: string;
}

export interface Order {
  id: number;
  orderNo: string;
  storeId: number;
  tableId: number | null;
  tableName: string;
  orderType: 'dine_in' | 'takeaway';
  status: OrderStatus;
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  paymentMethod: string | null;
  subtotalCents: number;
  discountCents: number;
  packingFeeCents: number;
  totalCents: number;
  couponCode: string | null;
  couponTitle: string | null;
  customerName: string;
  note: string;
  dinnerCount: number | null;
  source: 'customer' | 'cashier';
  accessToken?: string;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  paidAt: string | null;
  cancelReason: string;
  items: OrderItem[];
  payments?: Payment[];
}

export interface PublicBootstrap {
  store: PublicStore;
  table: { id: number; name: string; capacity: number; area: string } | null;
  categories: Category[];
  dishes: Dish[];
  coupons: Coupon[];
  serverTime: string;
}

export interface ServiceRequest {
  id: number;
  storeId: number;
  tableId: number | null;
  tableName: string;
  orderNo?: string;
  type: 'waiter' | 'water' | 'utensils' | 'checkout' | 'other';
  note: string;
  status: 'pending' | 'handled';
  createdAt: string;
  handledAt: string | null;
}

export interface MerchantOverview {
  today: {
    revenueCents: number;
    orderCount: number;
    avgTicketCents: number;
    pendingCount: number;
    preparingCount: number;
    readyCount: number;
    unpaidCents: number;
    refundCents: number;
    diningTableCount: number;
    totalTables: number;
  };
  trend: { date: string; label: string; revenueCents: number; orderCount: number }[];
  recentOrders: Order[];
  topDishes: { dishName: string; image: string; quantity: number; amountCents: number }[];
  tables: TableInfo[];
  pendingRequests: ServiceRequest[];
  paymentMix: { method: string; label: string; amountCents: number }[];
}

export interface ReportData {
  range: string;
  from: string;
  to: string;
  summary: {
    revenueCents: number;
    orderCount: number;
    avgTicketCents: number;
    discountCents: number;
    refundCents: number;
    unpaidCents: number;
  };
  trend: { date: string; label: string; revenueCents: number; orderCount: number }[];
  hourly: { hour: string; revenueCents: number; orderCount: number }[];
  topDishes: { dishName: string; image: string; quantity: number; amountCents: number }[];
  paymentMix: { method: string; label: string; amountCents: number; count: number }[];
  typeMix: { type: 'dine_in' | 'takeaway'; label: string; count: number; amountCents: number }[];
}

export interface CashierData {
  tables: (TableInfo & { orders: Order[] })[];
  unpaidTakeaway: Order[];
  today: { revenueCents: number; cashCents: number; onlineCents: number; unpaidCents: number };
}
