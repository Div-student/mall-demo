import express from "express";
import path from "node:path";

const app = express();
const PORT = process.env.PORT ?? 3000;

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ healthy: true, ts: Date.now() });
});

app.get("/api/banners", (_req, res) => {
  res.json({ banners: [] });
});

app.get("/api/products", (_req, res) => {
  res.json({ products: [] });
});

if (process.env.NODE_ENV === "production") {
  const webDist = path.resolve(import.meta.dirname, "../../web/dist");
  app.use(express.static(webDist));
  app.get("*splat", (_req, res) => {
    res.sendFile(path.join(webDist, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`mall-demo api listening on :${PORT}`);
});
