// Reference solution for Lab 4a: a tiny coffee shop that sells each order for a few sats.
//
// This server knows nothing about payments. aperture (the L402 gateway) stands in front of it:
// the menu is free, each order costs sats, and aperture lets an order through only after it is
// paid. The prices here (in the menu) must match the prices in aperture.yaml.
// No npm packages.
import http from "node:http";

const PORT = Number(process.env.PORT || 3005);
const HOST = process.env.HOST || "127.0.0.1";

const MENU = [
  { id: "espresso", name: "Espresso", price_sats: 20, description: "Short and strong." },
  { id: "latte", name: "Latte", price_sats: 40, description: "Espresso with steamed milk." },
];
let nextOrder = 1;

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body, null, 2));
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) break;
  }
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true });

  if (req.method === "GET" && url.pathname === "/api/menu") {
    return send(res, 200, {
      shop: "The Lightning Coffee Bar",
      currency: "sats",
      items: MENU.map((item) => ({
        ...item,
        order: `POST /api/order/${item.id} with JSON {"name": "your name"} (GET also works)`,
      })),
      how_to_pay: "Each order is paid with L402: the first request answers 402 with a Lightning invoice.",
    });
  }

  const order = url.pathname.match(/^\/api\/order\/([a-z]+)$/);
  if (order && (req.method === "GET" || req.method === "POST")) {
    const item = MENU.find((m) => m.id === order[1]);
    if (!item) return send(res, 404, { error: `We do not sell "${order[1]}". See GET /api/menu` });
    const body = req.method === "POST" ? await readBody(req) : {};
    const name = String(body.name || url.searchParams.get("name") || "friend").slice(0, 40);
    const number = String(nextOrder++).padStart(4, "0");
    return send(res, 200, {
      receipt: `#${number}`,
      item: item.name,
      price_sats: item.price_sats,
      for: name,
      message: `${item.name} for ${name}, ready in 2 minutes. Thank you!`,
      at: new Date().toISOString(),
    });
  }

  send(res, 404, { error: "Not found. Start with GET /api/menu" });
});

server.listen(PORT, HOST, () => console.log(`Coffee shop on http://${HOST}:${PORT}/api/menu (put aperture in front of it)`));
