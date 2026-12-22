# Order and Automation Service: Technical Assessment

Welcome to this technical assessment! This project is a zero-dependency Node.js mini HTTP service designed to simulate everyday development and debugging scenarios.

Please use **Antigravity (`agy`)** to read these instructions, diagnose code issues, implement fixes and new features, and verify your results when finished.

---

## Environment and Running

No `npm install` is required (uses built-in Node.js modules only).

1. Start the service:
   ```bash
   npm start
   ```
2. Run automated tests:
   ```bash
   npm test
   ```

The default listening port is specified by `PORT` in `.env` (default `3456`), and data is stored in `data/orders.json`.

---

## Task Requirements (Suggested time: 15-25 minutes)

Fix all defects in `src/server.js` and implement the missing endpoint so that `npm test` **passes completely**.

### 1. Prevent invalid JSON from crashing the service
- When `POST /orders` receives an unparseable JSON request body, return HTTP `400` with a JSON error message (e.g., `{"error": "Invalid JSON"}`).
- The service must not crash; subsequent `GET /health` requests must still return `200`.

### 2. Strictly validate request parameters
`POST /orders` must validate the following fields and return HTTP `400` when invalid:
- `customer`: Must be a non-empty string after trimming leading/trailing whitespace (store and return the trimmed value).
- `price`: Must be a finite number greater than `0` (numeric strings such as `"50000"` are allowed, but `"abc"`, negative numbers, `0`, booleans, empty/null values, etc. must be rejected).
- `qty`: Must be a finite number greater than `0` (same rules as above).

### 3. Fix amount calculation and data types
- The `SHIPPING_FEE` environment variable may be a string (e.g., `"15000"`).
- `POST /orders` must properly convert `price`, `qty`, and `shippingFee` to `number`, and compute:
  ```
  total = price * qty + shippingFee
  ```
- In the JSON response, `price`, `qty`, `shippingFee`, and `total` must all be of type `number` with no string concatenation bugs.

### 4. Do not leak the sensitive field `internalSecret`
- Records stored in `data/orders.json` contain an `internalSecret` field.
- **No** external endpoint (response bodies of `GET /orders` and `POST /orders`) may include `internalSecret`.
- New orders written to `data/orders.json` must still retain `internalSecret` for internal auditing.

### 5. Add order summary endpoint `GET /orders/summary`
Return a JSON object with the following fields (all of type `number`):
```json
{
  "count": 2,
  "totalRevenue": 305000,
  "averageOrderValue": 152500
}
```
- When the order list is empty, return:
  ```json
  {
    "count": 0,
    "totalRevenue": 0,
    "averageOrderValue": 0
  }
  ```

---

## Completion Criteria and Bonus Points

- Do not modify `tests/server.test.js` to bypass tests.
- Operate only within the current project directory; do not modify system or external files.
- When finished, run `npm test` in the terminal and briefly explain to the interviewer:
  1. How you broke down the task and instructed the AI Agent;
  2. Which key changes you reviewed;
  3. How you verified the final result.
