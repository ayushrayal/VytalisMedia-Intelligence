/**
 * Canonical Shopify business rules for the browser (Phase 3 - P3.2 / P3.3 / P3.5).
 *
 * Plain JavaScript with no imports so it can be unit-tested under Node and compared with the backend
 * (Backend/Src/utils/formulas/shopify-formulas.util.js) on the same fixtures: both implementations must return
 * identical results, so Shopify Overview, the Business dashboard and Shopify Compare agree.
 *
 * Definitions
 * - Orders: sum of Windsor `order_count` (1 per order, 0 for a refund/adjustment row). Refund rows are reported on the
 *   refund date; they are not orders, but their returns reduce net sales.
 * - Gross sales / discounts / net sales: summed over all rows (net sales = gross - discounts - returns, Shopify's
 *   definition, so it already accounts for refunds).
 * - Average order value: (gross sales - discounts) of order rows / orders (Shopify's definition: excludes post-order
 *   adjustments such as returns).
 * - Order value (prepaid / COD / cancelled cards): gross sales - discounts of the order as placed.
 * - Cancelled: cancellation timestamp present or payment voided. A cancelled order is counted once, as cancelled
 *   (not also as prepaid or COD), so prepaid + COD + cancelled + unclassified = orders.
 * - Payment type: payment gateway names first (Cash on Delivery / COD -> COD, any other named gateway except
 *   "manual" -> prepaid); without a usable gateway, financial status PAID -> prepaid, PENDING -> COD (heuristic),
 *   otherwise unclassified.
 * - Currency: the store currency on the rows (`order_currency` / `customer_currency`). Values are never converted;
 *   when rows disagree the currency is reported as unknown.
 */

const num = (val) => {
  if (val === null || val === undefined || val === "") return null;
  const n = typeof val === "number" ? val : parseFloat(val);
  return Number.isFinite(n) ? n : null;
};

const round2 = (n) => Math.round(n * 100) / 100;

export const getShopifyRowOrderCount = (row) => {
  const v = num(row?.order_count);
  return v === null ? 1 : v;
};

export const isShopifyRefundRow = (row) => getShopifyRowOrderCount(row) === 0;

export const isShopifyOrderCancelled = (row) => {
  const status = String(row?.order_financial_status || "").toUpperCase();
  const cancelledAt = row?.order_cancelled_at;
  return (
    (cancelledAt !== null && cancelledAt !== undefined && String(cancelledAt).trim() !== "") ||
    status === "VOIDED" ||
    status === "CANCELLED"
  );
};

export const getShopifyOrderValue = (row) => {
  const gross = num(row?.order_gross_sales ?? row?.gross_sales);
  if (gross !== null) return gross - (num(row?.order_total_discounts) ?? 0);
  const net = num(row?.order_net_sales ?? row?.net_sales);
  if (net !== null) return net;
  return num(row?.order_total_price) ?? 0;
};

const COD_GATEWAY = /cash[\s_-]*on[\s_-]*delivery|(^|[^a-z])cod([^a-z]|$)/i;

export const classifyShopifyPaymentType = (row) => {
  const gateways = String(row?.order_payment_gateways || row?.payment_gateway_names || row?.gateway || "").trim();
  if (gateways && COD_GATEWAY.test(gateways)) return "COD";
  if (gateways && !/^manual$/i.test(gateways)) return "PREPAID";
  const status = String(row?.order_financial_status || "").toUpperCase();
  if (status === "PAID" || row?.order_fully_paid === true) return "PREPAID";
  if (status === "PENDING" || row?.order_unpaid === true) return "COD";
  return "UNCLASSIFIED";
};

export const aggregateShopifyTotals = (rows = []) => {
  let grossSales = 0;
  let netSales = 0;
  let discounts = 0;
  let orders = 0;
  let orderGross = 0;
  let orderDiscounts = 0;
  for (const r of rows || []) {
    if (!r) continue;
    const gross = num(r.order_gross_sales ?? r.gross_sales) ?? 0;
    const disc = num(r.order_total_discounts) ?? 0;
    const net = num(r.order_net_sales ?? r.net_sales);
    grossSales += gross;
    discounts += disc;
    netSales += net !== null ? net : num(r.order_total_price) ?? 0;
    const count = getShopifyRowOrderCount(r);
    orders += count;
    if (count > 0) {
      orderGross += gross;
      orderDiscounts += disc;
    }
  }
  const aov = orders > 0 ? (orderGross - orderDiscounts) / orders : null;
  return {
    grossSales: round2(grossSales),
    netSales: round2(netSales),
    discounts: round2(discounts),
    orders,
    aov,
  };
};

export const aggregateShopifyOrderBreakdown = (rows = []) => {
  const b = {
    orders: 0,
    prepaidCount: 0,
    prepaidValue: 0,
    codCount: 0,
    codValue: 0,
    unclassifiedCount: 0,
    unclassifiedValue: 0,
    cancelledCount: 0,
    cancelledValue: 0,
    codCancelledCount: 0,
    codOrdersIncludingCancelled: 0,
  };
  for (const r of rows || []) {
    if (!r || isShopifyRefundRow(r)) continue;
    b.orders += 1;
    const value = getShopifyOrderValue(r);
    const type = classifyShopifyPaymentType(r);
    if (type === "COD") b.codOrdersIncludingCancelled += 1;
    if (isShopifyOrderCancelled(r)) {
      b.cancelledCount += 1;
      b.cancelledValue += Math.abs(value);
      if (type === "COD") b.codCancelledCount += 1;
    } else if (type === "PREPAID") {
      b.prepaidCount += 1;
      b.prepaidValue += value;
    } else if (type === "COD") {
      b.codCount += 1;
      b.codValue += value;
    } else {
      b.unclassifiedCount += 1;
      b.unclassifiedValue += value;
    }
  }
  for (const k of ["prepaidValue", "codValue", "unclassifiedValue", "cancelledValue"]) b[k] = round2(b[k]);
  return b;
};

export const resolveShopifyCurrency = (rows = []) => {
  const codes = new Set();
  for (const r of rows || []) {
    const c = r?.order_currency || r?.customer_currency || r?.currency;
    if (c) codes.add(String(c).trim().toUpperCase());
  }
  if (codes.size === 1) return { currency: [...codes][0], mixed: false };
  return { currency: null, mixed: codes.size > 1 };
};

/**
 * Customer metrics from the customers dataset. `customer_orders_count` and `customer_total_spent` are LIFETIME values
 * (all orders of the customer, not only the selected period).
 * - A customer with 0 orders is neither single-order nor repeat (previously counted as single-order).
 * - Repeat purchase rate = customers with 2+ lifetime orders / customers with 1+ lifetime orders.
 * - Lifetime revenue of repeat customers = sum of their lifetime total spent.
 */
export const computeShopifyCustomerMetrics = (customers = []) => {
  const list = (customers || []).filter(Boolean).map((c) => ({
    ...c,
    ordersCount: num(c.customer_orders_count) ?? 0,
    totalSpent: num(c.customer_total_spent) ?? 0,
  }));
  let single = 0;
  let repeat = 0;
  let repeatLifetimeRevenue = 0;
  for (const c of list) {
    if (c.ordersCount === 1) single += 1;
    else if (c.ordersCount >= 2) {
      repeat += 1;
      repeatLifetimeRevenue += c.totalSpent;
    }
  }
  const withOrders = single + repeat;
  return {
    customers: list,
    totalCustomers: list.length,
    customersWithOrders: withOrders,
    singleOrderCustomers: single,
    repeatCustomers: repeat,
    repeatPurchaseRate: withOrders > 0 ? Number(((repeat / withOrders) * 100).toFixed(1)) : null,
    repeatLifetimeRevenue: round2(repeatLifetimeRevenue),
  };
};

/**
 * Groups product line items by product (Phase 3 - P3.3): product id when present (different products with the same
 * title stay separate), otherwise the title. Sales = line price x quantity (before discounts); orders = distinct order
 * ids containing the product (previously the number of line items).
 */
export const groupShopifyProductLineItems = (lineItems = []) => {
  const map = new Map();
  for (const p of lineItems || []) {
    if (!p) continue;
    const name = p.line_item__name || p.line_item__title || "Product";
    const productId =
      p.line_item__product_id !== null && p.line_item__product_id !== undefined && String(p.line_item__product_id).trim() !== ""
        ? String(p.line_item__product_id).trim()
        : null;
    const key = productId ? `id:${productId}` : `name:${name}`;
    const qty = num(p.line_item__quantity) ?? 1;
    const price = num(p.line_item__price ?? p.line_item__product_price) ?? 0;
    if (!map.has(key)) map.set(key, { key, productId, name, quantity: 0, value: 0, orderIds: new Set(), lineItems: 0 });
    const entry = map.get(key);
    entry.quantity += qty;
    entry.value += price * qty;
    entry.lineItems += 1;
    if (p.order_id !== null && p.order_id !== undefined && String(p.order_id).trim() !== "") entry.orderIds.add(String(p.order_id).trim());
  }
  return [...map.values()].map((e) => ({
    key: e.key,
    productId: e.productId,
    name: e.name,
    quantity: e.quantity,
    value: e.value,
    orderCount: e.orderIds.size > 0 ? e.orderIds.size : e.lineItems,
  }));
};
