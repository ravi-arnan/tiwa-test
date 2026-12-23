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

function toPublicOrder({ internalSecret, ...order }) {
  return order;
}

function toPositiveNumber(value) {
  // Number(true) === 1, so only numbers and strings may be converted.
  const n = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function createServer(options = {}) {
  const dataFile = options.dataFile || DEFAULT_DATA_FILE;
  const shippingFee = Number(options.shippingFee ?? process.env.SHIPPING_FEE ?? '15000');
  const internalSecret = options.internalSecret ?? process.env.INTERNAL_SECRET ?? 'dev-secret';

  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');

    if (req.method === 'GET' && url.pathname === '/health') {
      return sendJson(res, 200, { status: 'ok' });
    }

    if (req.method === 'GET' && url.pathname === '/orders') {
      const orders = readOrders(dataFile).map(toPublicOrder);
      return sendJson(res, 200, orders);
    }

    if (req.method === 'GET' && url.pathname === '/orders/summary') {
      const orders = readOrders(dataFile);
      const count = orders.length;
      const totalRevenue = orders.reduce((sum, order) => sum + order.total, 0);
      const averageOrderValue = count > 0 ? totalRevenue / count : 0;
      return sendJson(res, 200, { count, totalRevenue, averageOrderValue });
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
        }catch {
          return sendJson(res, 400, { error: 'Invalid JSON' });
        }
        const customer = typeof input?.customer === 'string' ? input.customer.trim() : '';
        const price = toPositiveNumber(input?.price);
        const qty = toPositiveNumber(input?.qty);
        if (!customer || price === null || qty === null) {
          return sendJson(res, 400, { error: 'Invalid customer, price, or qty' });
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
        return sendJson(res, 201, toPublicOrder(newOrder));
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
