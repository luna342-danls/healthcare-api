import express from "express";
import { db } from "./db.js";

export const app = express();

// Columns users may filter or group by. User text is NEVER put into SQL directly:
// we look the key up in this list and use our own column name.
const COLUMNS = {
  condition: '"Medical Condition"',
  admission_type: '"Admission Type"',
  insurance: '"Insurance Provider"',
  gender: '"Gender"',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parseIntParam(value, name, { min, max, fallback }) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new HttpError(400, `${name} must be an integer between ${min} and ${max}`);
  }
  return n;
}

// Build a WHERE clause from the allowed filters in the query string
function buildWhere(query) {
  const clauses = [];
  const params = [];
  for (const [key, column] of Object.entries(COLUMNS)) {
    if (query[key] !== undefined) {
      clauses.push(`${column} = ? COLLATE NOCASE`);
      params.push(String(query[key]));
    }
  }
  return { where: clauses.length ? "WHERE " + clauses.join(" AND ") : "", params };
}

function groupColumn(query) {
  const by = query.by ?? "condition";
  if (!COLUMNS[by]) {
    throw new HttpError(400, `by must be one of: ${Object.keys(COLUMNS).join(", ")}`);
  }
  return { by, column: COLUMNS[by] };
}

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/admissions", (req, res) => {
  const limit = parseIntParam(req.query.limit, "limit", { min: 1, max: 100, fallback: 20 });
  const offset = parseIntParam(req.query.offset, "offset", { min: 0, max: 1000000, fallback: 0 });
  const { where, params } = buildWhere(req.query);

  const rows = db
    .prepare(
      `SELECT rowid AS id,
              "Age" AS age,
              "Gender" AS gender,
              "Medical Condition" AS condition,
              "Admission Type" AS admission_type,
              "Insurance Provider" AS insurance,
              ROUND("Billing Amount", 2) AS billing,
              "Length of Stay" AS length_of_stay,
              "Date of Admission" AS admitted
       FROM patients ${where}
       ORDER BY rowid
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const total = db.prepare(`SELECT COUNT(*) AS n FROM patients ${where}`).get(...params).n;
  res.json({ total, limit, offset, data: rows });
});

app.get("/api/stats/summary", (req, res) => {
  const { where, params } = buildWhere(req.query);
  const row = db
    .prepare(
      `SELECT COUNT(*) AS admissions,
              ROUND(AVG("Billing Amount"), 2) AS avg_billing,
              ROUND(AVG("Length of Stay"), 2) AS avg_length_of_stay,
              ROUND(AVG("Age"), 1) AS avg_age
       FROM patients ${where}`
    )
    .get(...params);
  res.json(row);
});

app.get("/api/stats/billing", (req, res) => {
  const { by, column } = groupColumn(req.query);
  const { where, params } = buildWhere(req.query);
  const data = db
    .prepare(
      `SELECT ${column} AS group_name,
              COUNT(*) AS admissions,
              ROUND(AVG("Billing Amount"), 2) AS avg_billing,
              ROUND(SUM("Billing Amount"), 0) AS total_billing
       FROM patients ${where}
       GROUP BY ${column}
       ORDER BY avg_billing DESC`
    )
    .all(...params);
  res.json({ by, data });
});

app.get("/api/stats/length-of-stay", (req, res) => {
  const { by, column } = groupColumn(req.query);
  const { where, params } = buildWhere(req.query);
  const data = db
    .prepare(
      `SELECT ${column} AS group_name,
              COUNT(*) AS admissions,
              ROUND(AVG("Length of Stay"), 2) AS avg_days,
              MIN("Length of Stay") AS min_days,
              MAX("Length of Stay") AS max_days
       FROM patients ${where}
       GROUP BY ${column}
       ORDER BY avg_days DESC`
    )
    .all(...params);
  res.json({ by, data });
});

app.get("/api/stats/admissions-by-month", (req, res) => {
  const { where, params } = buildWhere(req.query);
  const data = db
    .prepare(
      `SELECT "Admission Month" AS month, COUNT(*) AS admissions
       FROM patients ${where}
       GROUP BY month
       ORDER BY month`
    )
    .all(...params);
  res.json({ note: "First and last months are partial", data });
});

// Unknown routes
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Error handler (it needs exactly 4 parameters)
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});