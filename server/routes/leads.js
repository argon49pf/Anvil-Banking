const express = require("express");
const pool = require("../db");

const router = express.Router();

router.get("/api/leads", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name AS "Name", product_category AS "Product Category",
              product AS "Product", created_at AS "Created At"
       FROM leads ORDER BY created_at DESC, id DESC`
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
  if (!name || !productCategory || !product) {
    return res.status(400).json({ error: "Name, Product Category, and Product are required." });
  }

  try {
    const client = await pool.connect();
    let result;
    try {
      await client.query("BEGIN");
      const catalogMatch = await client.query(
        `SELECT c.id AS category_id, p.id AS product_id, c.name AS product_category, p.name AS product
         FROM products p
         JOIN product_categories c ON c.id = p.category_id
         WHERE LOWER(c.name) = LOWER($1) AND LOWER(p.name) = LOWER($2)
         FOR KEY SHARE OF c, p`,
        [productCategory, product]
      );
      if (!catalogMatch.rowCount) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "Choose a Product that belongs to the selected Product Category." });
      }
      const selectedCategory = catalogMatch.rows[0].product_category;
      const selectedProduct = catalogMatch.rows[0].product;
      const insertResult = await client.query(
        `INSERT INTO leads (name, product_category, product)
         VALUES ($1, $2, $3)
         RETURNING id, name AS "Name", product_category AS "Product Category",
                   product AS "Product", created_at AS "Created At"`,
        [name, selectedCategory, selectedProduct]
      );
      result = insertResult.rows[0];
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    res.status(201).json(result);
  } catch (error) {
    console.error("Could not create lead:", error.message);
    res.status(500).json({ error: "Could not create lead." });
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
