const express = require("express");
const pool = require("../db");

const router = express.Router();

const CUSTOMER_FIELDS = `
  id AS "Customer ID",
  CASE
    WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN 'Person'
    ELSE 'Business'
  END AS "Entity Type",
  first_name AS "First Name",
  last_name AS "Last Name",
  company_name AS "Company Name",
  relationship_status AS "Relationship Status",
  CASE
    WHEN NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL THEN CONCAT_WS(' ', first_name, last_name)
    ELSE company_name
  END AS "Name"
`;

router.get("/api/customers", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${CUSTOMER_FIELDS}
       FROM customers
       ORDER BY created_at DESC, id DESC`
    );
    res.json(rows);
  } catch (error) {
    console.error("Could not load customers:", error.message);
    res.status(500).json({ error: "Could not load customers." });
  }
});

router.get("/api/customers/duplicate", async (req, res) => {
  const entityType = req.query.entityType;
  const firstName = typeof req.query.firstName === "string" ? req.query.firstName.trim() : "";
  const lastName = typeof req.query.lastName === "string" ? req.query.lastName.trim() : "";
  const companyName = typeof req.query.companyName === "string" ? req.query.companyName.trim() : "";
  if ((entityType === "Person" && (!firstName || !lastName)) || (entityType === "Business" && !companyName) || !["Person", "Business"].includes(entityType)) {
    return res.status(400).json({ error: "Complete the required Entity Type fields before checking for duplicates." });
  }
  try {
    const { rows } = await pool.query(
      `SELECT ${CUSTOMER_FIELDS} FROM customers
       WHERE (
         ($1 = 'Person' AND LOWER(BTRIM(first_name)) = LOWER($2) AND LOWER(BTRIM(last_name)) = LOWER($3))
         OR ($1 = 'Business' AND NULLIF(BTRIM(first_name), '') IS NULL AND NULLIF(BTRIM(last_name), '') IS NULL AND LOWER(BTRIM(company_name)) = LOWER($4))
       ) ORDER BY id LIMIT 1`,
      [entityType, firstName, lastName, companyName]
    );
    res.json({ duplicate: rows[0] || null });
  } catch (error) {
    console.error("Could not check customer duplicates:", error.message);
    res.status(500).json({ error: "Could not check for existing customers." });
  }
});

router.get("/api/customers/search", async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (!query) return res.json({ customers: [] });
  try {
    const { rows } = await pool.query(
      `SELECT ${CUSTOMER_FIELDS} FROM customers
       WHERE NULLIF(BTRIM(first_name), '') IS NOT NULL AND NULLIF(BTRIM(last_name), '') IS NOT NULL
         AND CONCAT_WS(' ', first_name, last_name) ILIKE $1
       ORDER BY CASE WHEN LOWER(CONCAT_WS(' ', first_name, last_name)) = LOWER($2) THEN 0 ELSE 1 END, first_name, last_name
       LIMIT 8`,
      [`%${query}%`, query]
    );
    res.json({ customers: rows });
  } catch (error) {
    console.error("Could not search customers:", error.message);
    res.status(500).json({ error: "Could not search Customers." });
  }
});

router.get("/api/customers/:id/leads", async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: "Invalid Customer ID." });
  try {
    const customer = await pool.query("SELECT id FROM customers WHERE id = $1", [req.params.id]);
    if (!customer.rowCount) return res.status(404).json({ error: "Customer not found." });
    const { rows } = await pool.query(
      `SELECT l.id AS "Lead ID", l.name AS "Name",
              l.product_category AS "Product Category", l.product AS "Product",
              l.status AS "Status", l.created_at AS "Created At"
       FROM leads l WHERE l.customer_id = $1
       ORDER BY l.created_at DESC, l.id DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (error) {
    console.error("Could not load Customer Leads:", error.message);
    res.status(500).json({ error: "Could not load related Leads." });
  }
});

router.post("/api/customers", async (req, res) => {
  const firstName = typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
  const lastName = typeof req.body?.lastName === "string" ? req.body.lastName.trim() : "";
  const companyName = typeof req.body?.companyName === "string" ? req.body.companyName.trim() : "";

  const hasCompletePersonName = Boolean(firstName && lastName);
  const hasCompanyOnly = Boolean(companyName && !firstName && !lastName);
  if (!hasCompletePersonName && !hasCompanyOnly) {
    return res.status(400).json({ error: "Enter both First Name and Last Name, or enter Company Name by itself. You may also enter all three." });
  }
  if ([firstName, lastName, companyName].some((value) => value.length > 200)) {
    return res.status(400).json({ error: "Customer names must be 200 characters or fewer." });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO customers (first_name, last_name, company_name)
       VALUES ($1, $2, $3)
       RETURNING ${CUSTOMER_FIELDS}`,
      [firstName || null, lastName || null, companyName || null]
    );
    res.status(201).json(rows[0]);
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "An Account with the same name already exists. Use the existing Account instead." });
    }
    console.error("Could not create customer:", error.message);
    res.status(500).json({ error: "Could not create customer." });
  }
});

module.exports = router;
