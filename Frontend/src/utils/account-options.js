/**
 * Display options for the Meta account / Shopify store selectors (presentation only).
 *
 * The closed selector and the menu show the account or store name only. Internal identifiers (Meta ad account ids,
 * Shopify ids / domains) stay in the option `value` and in API state, never as ordinary UI text. A secondary line is
 * added only when two entries share the same name, so they can still be told apart.
 *
 * @param {Array<Object>} items
 * @param {{ getValue: Function, getLabel: Function, getDisambiguation?: Function }} accessors
 * @returns {Array<{ value: string, label: string, hint?: string }>}
 */
export const buildAccountOptions = (items = [], { getValue, getLabel, getDisambiguation }) => {
  const list = Array.isArray(items) ? items : [];
  const norm = (label) => String(label || "").trim().toLowerCase();
  const counts = new Map();
  list.forEach((item) => {
    const key = norm(getLabel(item));
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return list.map((item) => {
    const label = String(getLabel(item) || "").trim();
    const duplicated = (counts.get(norm(label)) || 0) > 1;
    const hint = duplicated && getDisambiguation ? getDisambiguation(item) : undefined;
    return { value: getValue(item), label, ...(hint ? { hint } : {}) };
  });
};

/** "Account ending 4010": only used to tell apart two Meta accounts that have the same name. */
export const metaAccountEnding = (accountId) => {
  const digits = String(accountId || "").replace(/\D/g, "");
  return digits.length >= 4 ? `Account ending ${digits.slice(-4)}` : undefined;
};

export default buildAccountOptions;
