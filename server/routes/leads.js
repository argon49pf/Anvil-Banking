const express = require("express");
const pool = require("../db");

const router = express.Router();
const LEAD_STATUSES = ["New", "Qualifying", "Unqualified", "Converted"];

router.get("/api/leads", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT l.id, l.id AS "Lead ID", l.name AS "Name",
              COALESCE(c.company_name, CONCAT_WS(' ', c.first_name, c.last_name)) AS "Customer",
              l.product_category AS "Product Category", l.product AS "Product",
              l.status AS "Status", l.created_at AS "Created At"
       FROM leads l
       LEFT JOIN customers c ON c.id = l.customer_id
       ORDER BY l.created_at DESC, l.id DESC`
    );
    res.json(rows);
  } catch (error) {
    console.error("Could not load leads:", error.message);
    res.status(500).json({ error: "Could not load leads." });
  }
});

router.post("/api/leads", async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const productCategory = typeof req.body?.productCategory === "string" ? req.body.productCategory.trim() : "";
  const product = typeof req.body?.product === "string" ? req.body.product.trim() : "";
  const customerId = typeof req.body?.customerId === "string" || typeof req.body?.customerId === "number"
    ? String(req.body.customerId)
    : "";
  const status = req.body?.status === undefined ? "New" : req.body.status;
  if (!name || !productCategory || !product || !/^\d+$/.test(customerId)) {
    return res.status(400).json({ error: "Name, Customer, Product Category, and Product are required." });
  }
  if (!LEAD_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${LEAD_STATUSES.join(", ")}.` });
  }

  try {
    const transactionResult = await pool.transaction(async (client) => {
      const customerMatch = await client.query(
        "SELECT id FROM customers WHERE id = $1 FOR KEY SHARE",
        [customerId]
      );
      if (!customerMatch.rowCount) {
        return { error: "Choose an existing Customer." };
      }
      const catalogMatch = await client.query(
        `SELECT c.id AS category_id, p.id AS product_id, c.name AS product_category, p.name AS product
         FROM products p
         JOIN product_categories c ON c.id = p.category_id
         WHERE LOWER(c.name) = LOWER($1) AND LOWER(p.name) = LOWER($2)
         FOR KEY SHARE OF c, p`,
        [productCategory, product]
      );
      if (!catalogMatch.rowCount) {
        return { error: "Choose a Product that belongs to the selected Product Category." };
      }
      const selectedCategory = catalogMatch.rows[0].product_category;
      const selectedProduct = catalogMatch.rows[0].product;
      const insertResult = await client.query(
        `INSERT INTO leads (name, customer_id, product_category, product, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, id AS "Lead ID", name AS "Name", customer_id AS "Customer ID",
                   product_category AS "Product Category", product AS "Product",
                   status AS "Status", created_at AS "Created At"`,
        [name, customerId, selectedCategory, selectedProduct, status]
      );
      return { lead: insertResult.rows[0] };
    });
    if (transactionResult.error) return res.status(400).json({ error: transactionResult.error });
    res.status(201).json(transactionResult.lead);
  } catch (error) {
    console.error("Could not create lead:", error.message);
    res.status(500).json({ error: "Could not create lead." });
  }
});

router.patch("/api/leads/:id", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid lead ID." });
  const status = req.body?.status;
  if (!LEAD_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Status must be one of: ${LEAD_STATUSES.join(", ")}.` });
  }
  try {
    const { rows, rowCount } = await pool.query(
      `UPDATE leads SET status = $1 WHERE id = $2
       RETURNING id, id AS "Lead ID", name AS "Name", customer_id AS "Customer ID",
                 product_category AS "Product Category",
                 product AS "Product", status AS "Status", created_at AS "Created At"`,
      [status, req.params.id]
    );
    if (!rowCount) return res.status(404).json({ error: "Lead not found." });
    res.json(rows[0]);
  } catch (error) {
    console.error("Could not update lead status:", error.message);
    res.status(500).json({ error: "Could not update lead status." });
  }
});

router.delete("/api/leads/:id", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid lead ID." });
  try {
    const { rowCount } = await pool.query("DELETE FROM leads WHERE id = $1", [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: "Lead not found." });
    res.status(204).end();
  } catch (error) {
    console.error("Could not delete lead:", error.message);
    res.status(500).json({ error: "Could not delete lead." });
  }
});

module.exports = router;
