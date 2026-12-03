import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let server;
let base;
let tmpDir;

before(async () => {
  // Build a tiny database with known values
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "api-test-"));
  const dbFile = path.join(tmpDir, "test.db");
  const db = new Database(dbFile);
  db.exec(`CREATE TABLE patients (
    "Age" INTEGER, "Gender" TEXT, "Medical Condition" TEXT,
    "Admission Type" TEXT, "Insurance Provider" TEXT, "Billing Amount" REAL,
    "Length of Stay" INTEGER, "Date of Admission" TEXT, "Admission Month" TEXT)`);
  const insert = db.prepare("INSERT INTO patients VALUES (?,?,?,?,?,?,?,?,?)");
  insert.run(30, "Male", "Asthma", "Urgent", "Cigna", 1000, 5, "2023-01-10", "2023-01");
  insert.run(40, "Female", "Asthma", "Elective", "Aetna", 3000, 10, "2023-01-20", "2023-01");
  insert.run(50, "Male", "Diabetes", "Emergency", "Cigna", 2000, 15, "2023-02-05", "2023-02");
  insert.run(60, "Female", "Diabetes", "Urgent", "Medicare", null, 20, "2023-02-15", "2023-02");
  db.close();

  // The app reads DB_PATH when it loads, so set it first and import afterwards
  process.env.DB_PATH = dbFile;
  const { app } = await import("../src/app.js");
  server = app.listen(0); // port 0 = any free port
  base = `http://localhost:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function get(p) {
  const res = await fetch(base + p);
  return { status: res.status, body: await res.json() };
}

test("health check returns ok", async () => {
  const { status, body } = await get("/health");
  assert.equal(status, 200);
  assert.equal(body.status, "ok");
});

test("admissions returns all rows and only whitelisted fields", async () => {
  const { status, body } = await get("/api/admissions");
  assert.equal(status, 200);
  assert.equal(body.total, 4);
  assert.deepEqual(Object.keys(body.data[0]), [
    "id", "age", "gender", "condition", "admission_type",
    "insurance", "billing", "length_of_stay", "admitted",
  ]);
});

test("pagination respects limit and keeps the full total", async () => {
  const { body } = await get("/api/admissions?limit=2");
  assert.equal(body.data.length, 2);
  assert.equal(body.total, 4);
});

test("condition filter is case-insensitive", async () => {
  const { body } = await get("/api/admissions?condition=asthma");
  assert.equal(body.total, 2);
});

test("invalid limit returns 400 with a message", async () => {
  const { status, body } = await get("/api/admissions?limit=abc");
  assert.equal(status, 400);
  assert.match(body.error, /limit/);
});

test("limit above the maximum returns 400", async () => {
  const { status } = await get("/api/admissions?limit=101");
  assert.equal(status, 400);
});

test("summary calculates averages", async () => {
  const { body } = await get("/api/stats/summary");
  assert.equal(body.admissions, 4);
  assert.equal(body.avg_length_of_stay, 12.5);
});

test("billing average ignores missing values", async () => {
  const { body } = await get("/api/stats/billing?by=condition");
  const diabetes = body.data.find((d) => d.group_name === "Diabetes");
  assert.equal(diabetes.admissions, 2);   // both rows counted
  assert.equal(diabetes.avg_billing, 2000); // the NULL bill is skipped
});

test("grouping by a column that is not allowed returns 400", async () => {
  const { status } = await get("/api/stats/billing?by=name");
  assert.equal(status, 400);
});

test("admissions by month groups correctly", async () => {
  const { body } = await get("/api/stats/admissions-by-month");
  assert.equal(body.data.length, 2);
  assert.equal(body.data[0].admissions, 2);
});

test("unknown route returns 404", async () => {
  const { status } = await get("/nope");
  assert.equal(status, 404);
});