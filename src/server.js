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

function sanitizeOrder(order) {
  const { internalSecret, ...publicOrder } = order;
  return publicOrder;
}

function parseShippingFee(raw) {
  if (typeof raw === 'boolean' || raw === null || raw === undefined) {
    return 15000;
  }
  if (typeof raw === 'string' && raw.trim() === '') {
    return 15000;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : 15000;
}

function parsePositiveNumber(value) {
  if (typeof value === 'boolean' || value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return num;
}

function validateOrderInput(input) {
  if (typeof input.customer !== 'string' || input.customer.trim() === '') {
    return { error: 'customer must be a non-empty string' };
  }
  const price = parsePositiveNumber(input.price);
  if (price === null) {
    return { error: 'price must be a finite number greater than 0' };
  }
  const qty = parsePositiveNumber(input.qty);
  if (qty === null) {
    return { error: 'qty must be a finite number greater than 0' };
  }
  return {
    value: {
      customer: input.customer.trim(),
      price,
      qty,
    },
  };
}

function createServer(options = {}) {
  const dataFile = options.dataFile || DEFAULT_DATA_FILE;
  const shippingFee = parseShippingFee(options.shippingFee ?? process.env.SHIPPING_FEE);
  const internalSecret = options.internalSecret ?? process.env.INTERNAL_SECRET ?? 'dev-secret';

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { status: 'ok' });
    }

    if (req.method === 'GET' && url.pathname === '/orders/summary') {
      const orders = readOrders(dataFile);
      const count = orders.length;
      const totalRevenue = orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
      const averageOrderValue = count === 0 ? 0 : totalRevenue / count;
      return sendJson(res, 200, { count, totalRevenue, averageOrderValue });
    }

    if (req.method === 'GET' && url.pathname === '/orders') {
      const orders = readOrders(dataFile);
      return sendJson(res, 200, orders.map(sanitizeOrder));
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

        if (input === null || typeof input !== 'object' || Array.isArray(input)) {
          return sendJson(res, 400, { error: 'Invalid JSON' });
        }

        const validation = validateOrderInput(input);
        if (validation.error) {
          return sendJson(res, 400, { error: validation.error });
        }

        const { customer, price, qty } = validation.value;
        const orders = readOrders(dataFile);
        const nextId = orders.length > 0 ? Math.max(...orders.map((o) => o.id)) + 1 : 1;
        const total = price * qty + shippingFee;

        const newOrder = {
          id: nextId,
          customer,
          price,
          qty,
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
