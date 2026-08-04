/**
 * stock.js — Live Stock Computation Engine
 *
 * getItemStock(client, itemId, departmentId, asOfDate)
 * Computes live current stock from items.opening_stock + stock_movements.
 * Single source of truth — no cached stock column.
 */

"use strict";

const ROUND = (n) => Math.round(n * 10000) / 10000;

/**
 * Compute real-time stock balance of an item.
 *
 * @param {import('pg').PoolClient|import('pg').Pool} client
 * @param {number} itemId
 * @param {number|null} [departmentId]
 * @param {string|null} [asOfDate]  ISO date string
 */
async function getItemStock(client, itemId, departmentId = null, asOfDate = null, companyId = null) {
  const asOf = asOfDate || new Date().toISOString().slice(0, 10);

  const itemQuery = companyId
    ? `SELECT i.id, i.name, i.unit, i.opening_stock::float AS opening_stock, ig.name AS group_name
       FROM items i JOIN item_groups ig ON ig.id = i.group_id
       WHERE i.id = $1 AND i.company_id = $2`
    : `SELECT i.id, i.name, i.unit, i.opening_stock::float AS opening_stock, ig.name AS group_name
       FROM items i JOIN item_groups ig ON ig.id = i.group_id
       WHERE i.id = $1`;
  const itemParams = companyId ? [itemId, companyId] : [itemId];

  const itemRes = await client.query(itemQuery, itemParams);

  if (itemRes.rows.length === 0) {
    throw new Error(`Item with id=${itemId} not found.`);
  }

  const item = itemRes.rows[0];

  const conditions = ["item_id = $1", "entry_date <= $2"];
  const params     = [itemId, asOf];

  if (departmentId) {
    params.push(Number(departmentId));
    conditions.push(`department_id = $${params.length}`);
  }

  if (companyId) {
    params.push(Number(companyId));
    conditions.push(`company_id = $${params.length}`);
  }

  const { rows } = await client.query(
    `SELECT
       COALESCE(SUM(CASE WHEN movement_type IN ('purchase', 'production_in', 'adjustment') THEN qty ELSE 0 END), 0)::float AS total_in,
       COALESCE(SUM(CASE WHEN movement_type IN ('sale', 'production_out') THEN qty ELSE 0 END), 0)::float AS total_out
     FROM stock_movements
     WHERE ${conditions.join(" AND ")}`,
    params
  );

  const totalIn  = parseFloat(rows[0].total_in || 0);
  const totalOut = parseFloat(rows[0].total_out || 0);

  const currentStock = ROUND((departmentId ? 0 : item.opening_stock) + totalIn - totalOut);

  return {
    itemId:       item.id,
    itemName:     item.name,
    unit:         item.unit,
    groupName:    item.group_name,
    openingStock: departmentId ? 0 : item.opening_stock,
    totalIn,
    totalOut,
    currentStock,
    departmentId: departmentId ? Number(departmentId) : null,
    asOfDate:     asOf,
  };
}

module.exports = { getItemStock };
