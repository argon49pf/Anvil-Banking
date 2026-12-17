const express = require("express");
const pool = require("../db");

const router = express.Router();

router.get("/api/product-categories", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT c.id, c.name,
              (SELECT COUNT(*)::int FROM leads l WHERE LOWER(l.product_category) = LOWER(c.name)) AS "usageCount",
              COALESCE(json_agg(json_build_object(
                'id', p.id,
                'name', p.name,
                'usageCount', (SELECT COUNT(*)::int FROM leads l
                  WHERE LOWER(l.product_category) = LOWER(c.name) AND LOWER(l.product) = LOWER(p.name))
              ) ORDER BY p.name) FILTER (WHERE p.id IS NOT NULL), '[]') AS products
       FROM product_categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.name`
    );
    res.json(rows);
  } catch (error) {
    console.error("Could not load product categories:", error.message);
    res.status(500).json({ error: "Could not load product categories." });
  }
});

router.delete("/api/product-categories/:id", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid Product Category ID." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const categoryResult = await client.query(
      "SELECT id, name FROM product_categories WHERE id = $1 FOR UPDATE",
      [req.params.id]
    );
    if (!categoryResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Product Category not found." });
    }
    const category = categoryResult.rows[0];
    const usageResult = await client.query(
      "SELECT COUNT(*)::int AS count FROM leads WHERE LOWER(product_category) = LOWER($1)",
      [category.name]
    );
    const productUsageResult = await client.query(
      `SELECT COUNT(*)::int AS count
       FROM products p JOIN leads l
         ON LOWER(l.product_category) = LOWER($1) AND LOWER(l.product) = LOWER(p.name)
       WHERE p.category_id = $2`,
      [category.name, category.id]
    );
    if (usageResult.rows[0].count > 0 || productUsageResult.rows[0].count > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This Product Category is used by existing records and cannot be deleted." });
    }
    await client.query("DELETE FROM products WHERE category_id = $1", [category.id]);
    await client.query("DELETE FROM product_categories WHERE id = $1", [category.id]);
    await client.query("COMMIT");
    res.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Could not delete product category:", error.message);
    res.status(500).json({ error: "Could not delete Product Category." });
  } finally {
    client.release();
  }
});

router.post("/api/product-categories", async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  if (!name) return res.status(400).json({ error: "Product Category Name is required." });
  if (name.length > 200) return res.status(400).json({ error: "Product Category Name must be 200 characters or fewer." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const categoryResult = await client.query(
      "INSERT INTO product_categories (name) VALUES ($1) RETURNING id, name",
      [name]
    );
    const category = categoryResult.rows[0];
    await client.query("COMMIT");
    res.status(201).json({ ...category, products: [] });
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      return res.status(409).json({ error: "A Product Category or Product with one of those names already exists." });
    }
    console.error("Could not create product category:", error.message);
    res.status(500).json({ error: "Could not create product category." });
  } finally {
    client.release();
  }
});

router.post("/api/products", async (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const categoryId = typeof req.body?.categoryId === "string" || typeof req.body?.categoryId === "number"
    ? String(req.body.categoryId)
    : "";
  if (!name || name.length > 200) {
    return res.status(400).json({ error: "Product Name must be between 1 and 200 characters." });
  }
  if (!/^\d+$/.test(categoryId)) {
    return res.status(400).json({ error: "Select a Product Category for this Product." });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO products (name, category_id)
       VALUES ($1, $2)
       RETURNING id, name, category_id AS "categoryId"`,
      [name, categoryId]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "A Product with that name already exists." });
    if (error.code === "23503") return res.status(400).json({ error: "Select an existing Product Category." });
    console.error("Could not create product:", error.message);
    res.status(500).json({ error: "Could not create product." });
  }
});

router.delete("/api/products/:id", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid Product ID." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const productResult = await client.query(
      `SELECT p.id, p.name, c.name AS category_name
       FROM products p JOIN product_categories c ON c.id = p.category_id
       WHERE p.id = $1 FOR UPDATE OF p`,
      [req.params.id]
    );
    if (!productResult.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Product not found." });
    }
    const product = productResult.rows[0];
    const usageResult = await client.query(
      "SELECT COUNT(*)::int AS count FROM leads WHERE LOWER(product) = LOWER($1)",
      [product.name]
    );
    if (usageResult.rows[0].count > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "This Product is used by existing records and cannot be deleted." });
    }
    await client.query("DELETE FROM products WHERE id = $1", [product.id]);
    await client.query("COMMIT");
    res.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Could not delete product:", error.message);
    res.status(500).json({ error: "Could not delete Product." });
  } finally {
    client.release();
  }
});

module.exports = router;
