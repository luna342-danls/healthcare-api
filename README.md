# Healthcare Admissions API

A read-only REST API built with Node.js, Express and SQLite that serves the cleaned
hospital admissions data from my [Hospital Admissions Dashboard](https://github.com/luna342-danls/hospital-admissions-dashboard)
project (synthetic data, 54,966 records, 2019-2024).

## Features
- Paginated admissions list with filters
- Statistics endpoints: summary, billing, length of stay, admissions by month
- Input validation with clear 400 errors, plus 404 and 500 handling
- Read-only database connection, so the API cannot change data
- Parameterized queries and a column whitelist (protection against SQL injection)
- Private fields (name, doctor, hospital, room number) are never exposed
- 11 automated tests using Node's built-in test runner

## Endpoints
| Method | Path | Description |
|---|---|---|
| GET | `/health` | Server status |
| GET | `/api/admissions` | List admissions (`limit` 1-100, `offset`) |
| GET | `/api/stats/summary` | Counts and averages |
| GET | `/api/stats/billing?by=` | Average and total billing per group |
| GET | `/api/stats/length-of-stay?by=` | Average, min and max stay per group |
| GET | `/api/stats/admissions-by-month` | Admissions per month |

**Filters** (all list and stats endpoints): `condition`, `admission_type`, `insurance`, `gender`
(case-insensitive). **Grouping** (`by`): `condition`, `admission_type`, `insurance`, `gender`.

## Example
```
GET /api/admissions?limit=1&condition=Asthma
```
```json
{
  "total": 9095,
  "limit": 1,
  "offset": 0,
  "data": [
    {
      "id": 6,
      "age": 36,
      "gender": "Male",
      "condition": "Asthma",
      "admission_type": "Urgent",
      "insurance": "UnitedHealthcare",
      "billing": 48145.11,
      "length_of_stay": 4,
      "admitted": "2023-12-20"
    }
  ]
}
```

More requests to try:
```
GET /api/stats/billing?by=insurance
GET /api/stats/length-of-stay?by=admission_type&condition=Asthma
GET /api/stats/admissions-by-month
```

## Errors
| Status | Example |
|---|---|
| 400 | `/api/admissions?limit=abc` returns `{"error": "limit must be an integer between 1 and 100"}` |
| 400 | `/api/stats/billing?by=name` returns a message listing the allowed values |
| 404 | Unknown route |
| 500 | Unexpected server error (details are logged, not shown to the client) |

## Run it
```bash
npm install
# Create data/healthcare.db with the cleaning pipeline in the dashboard repo
# (clean_data.py, then analysis.py), then copy it into ./data/
npm start            # http://localhost:3000
npm test             # runs against a small test database, no real data needed
```
Set `DB_PATH` and `PORT` environment variables to change the database file or port.

## Design decisions
- **Read-only database:** the API only needs to read, so it cannot modify data even by mistake.
- **Column whitelist:** SQL placeholders cannot be used for column names, so only keys from a fixed
  list are accepted and mapped to column names in code.
- **Billing averages skip the 106 invalid negative bills** that were set to missing during cleaning.
- **Test database with known values** makes exact assertions possible and keeps tests independent of the real data.

## Limitations
- The data is artificially generated, so statistics are nearly uniform and not real healthcare insights.
- The first and last months (May 2019 and May 2024) are partial.
- No authentication or rate limiting. It is a portfolio project, not production-ready.

## Tech
Node.js 18+, Express, better-sqlite3, node:test