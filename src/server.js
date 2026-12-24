const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadEnv } = require('./config');

loadEnv();

const DEFAULT_PORT = Number(process.env.PORT || 3456);
const DEFAULT_DATA_FILE = path.join(__dirname, '..', 'data', 'orders.json');

function readOrders(dataFile) {
  const raw = fs.readFileSync(dataFile, 'utf8');
  return JSON.parse(raw);
}

function writeOrders(dataFile, orders) {
  fs.writeFileSync(dataFile, JSON.stringify(orders, null, 2), 'utf8');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

/**
 * Parses a positive finite number from a number or non-empty numeric string.
 */
function parsePositiveNumber(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return num;
}

/**
 * Strips internalSecret before sending an order record in public API responses.
 */
function sanitizeOrder(order) {
  const { internalSecret: _secret, ...publicOrder } = order;
  return publicOrder;
}

/**
 * Validates and normalizes the payload for creating a new order.
 */
function validateOrderInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'Request body must be a JSON object' };
  }

  const customer = typeof input.customer === 'string' ? input.customer.trim() : '';
  const price = parsePositiveNumber(input.price);
  const qty = parsePositiveNumber(input.qty);

  if (!customer || price === null || qty === null) {
    return {
      error: 'Invalid input: customer must be a non-empty string, price and qty must be positive numbers',
    };
  }

  return { customer, price, qty };
}

function createServer(options = {}) {
  const dataFile = options.dataFile || DEFAULT_DATA_FILE;
  const rawShippingFee = options.shippingFee ?? process.env.SHIPPING_FEE ?? '15000';
  const shippingFee = Number(rawShippingFee);
  if (!Number.isFinite(shippingFee) || shippingFee < 0) {
    throw new Error(`Invalid SHIPPING_FEE: ${rawShippingFee}`);
  }
  const internalSecret = options.internalSecret ?? process.env.INTERNAL_SECRET ?? 'dev-secret';

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { status: 'ok' });
    }

    if (req.method === 'GET' && url.pathname === '/orders') {
      const orders = readOrders(dataFile);
      return sendJson(res, 200, orders.map(sanitizeOrder));
    }

    if (req.method === 'GET' && url.pathname === '/orders/summary') {
      const orders = readOrders(dataFile);
      const count = orders.length;
      const totalRevenue = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
      const averageOrderValue = count === 0 ? 0 : totalRevenue / count;
      return sendJson(res, 200, {
        count,
        totalRevenue,
        averageOrderValue,
      });
    }

    if (req.method === 'POST' && url.pathname === '/orders') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        let input;
        try {
          input = JSON.parse(body);
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON' });
        }

        const validated = validateOrderInput(input);
        if (validated.error) {
          return sendJson(res, 400, { error: validated.error });
        }

        const orders = readOrders(dataFile);
        const nextId = orders.length > 0 ? Math.max(...orders.map((o) => o.id)) + 1 : 1;
        const total = validated.price * validated.qty + shippingFee;

        const newOrder = {
          id: nextId,
          customer: validated.customer,
          price: validated.price,
          qty: validated.qty,
          shippingFee,
          total,
          internalSecret,
          createdAt: new Date().toISOString(),
        };

        orders.push(newOrder);
        writeOrders(dataFile, orders);
        return sendJson(res, 201, sanitizeOrder(newOrder));
      });
      return;
    }

    return sendJson(res, 404, { error: 'Not Found' });
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(DEFAULT_PORT, () => {
    console.log(`Order service listening on http://localhost:${DEFAULT_PORT}`);
  });
}

module.exports = { createServer };
