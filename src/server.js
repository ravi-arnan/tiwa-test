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

function parsePositiveNumber(value) {
  if (typeof value === 'boolean' || value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    if (value.trim() === '') {
      return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  return null;
}

function createServer(options = {}) {
  const dataFile = options.dataFile || DEFAULT_DATA_FILE;
  const shippingFee = Number(options.shippingFee ?? process.env.SHIPPING_FEE ?? 15000);
  const internalSecret = options.internalSecret ?? process.env.INTERNAL_SECRET ?? 'dev-secret';

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { status: 'ok' });
    }

    if (req.method === 'GET' && url.pathname === '/orders/summary') {
      const orders = readOrders(dataFile);
      const count = orders.length;
      if (count === 0) {
        return sendJson(res, 200, {
          count: 0,
          totalRevenue: 0,
          averageOrderValue: 0,
        });
      }
      const totalRevenue = orders.reduce((sum, order) => sum + Number(order.total), 0);
      return sendJson(res, 200, {
        count,
        totalRevenue,
        averageOrderValue: totalRevenue / count,
      });
    }

    if (req.method === 'GET' && url.pathname === '/orders') {
      const orders = readOrders(dataFile).map(sanitizeOrder);
      return sendJson(res, 200, orders);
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

        if (!input || typeof input !== 'object' || Array.isArray(input)) {
          return sendJson(res, 400, { error: 'Invalid request body' });
        }

        const customer = typeof input.customer === 'string' ? input.customer.trim() : '';
        if (!customer) {
          return sendJson(res, 400, { error: 'customer must be a non-empty string' });
        }

        const price = parsePositiveNumber(input.price);
        if (price === null) {
          return sendJson(res, 400, { error: 'price must be a finite number greater than 0' });
        }

        const qty = parsePositiveNumber(input.qty);
        if (qty === null) {
          return sendJson(res, 400, { error: 'qty must be a finite number greater than 0' });
        }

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
