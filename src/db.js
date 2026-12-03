import Database from "better-sqlite3";

const dbPath = process.env.DB_PATH || "data/healthcare.db";

// Read-only: the API can never change the data
export const db = new Database(dbPath, { readonly: true, fileMustExist: true });