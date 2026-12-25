const express = require("express");
const { Pool } = require("pg");

// pg otomatis baca env: PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE
const pool = new Pool();
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const VERSION = process.env.APP_VERSION || "dev";

async function initDb(retries = 30) {
  for (let i = 1; i <= retries; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS todos (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL,
          done BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      console.log("DB ready");
      return;
    } catch (err) {
      console.log(`DB belum siap (${i}/${retries}): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error("Gagal konek ke database");
}

app.get("/", (req, res) => {
  res.json({ app: "simple-api", version: VERSION, pod: process.env.HOSTNAME });
});

// liveness: proses hidup
app.get("/livez", (req, res) => res.send("ok"));

// readiness: DB bisa diakses
app.get("/healthz", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.send("ok");
  } catch (err) {
    res.status(503).send("db not ready");
  }
});

app.get("/todos", async (req, res) => {
  const { rows } = await pool.query("SELECT * FROM todos ORDER BY id");
  res.json(rows);
});

app.get("/stats", async (req, res) => {
  const { rows } = await pool.query(
    "SELECT count(*)::int AS total, count(*) FILTER (WHERE done)::int AS done FROM todos"
  );
  res.json({ ...rows[0], pod: process.env.HOSTNAME, version: VERSION });
});

app.post("/todos", async (req, res) => {
  const { title } = req.body || {};
  if (!title) return res.status(400).json({ error: "title wajib diisi" });
  const { rows } = await pool.query(
    "INSERT INTO todos (title) VALUES ($1) RETURNING *",
    [title]
  );
  res.status(201).json(rows[0]);
});

app.patch("/todos/:id", async (req, res) => {
  const { rows } = await pool.query(
    "UPDATE todos SET done = NOT done WHERE id = $1 RETURNING *",
    [req.params.id]
  );
  if (!rows.length) return res.status(404).json({ error: "not found" });
  res.json(rows[0]);
});

app.delete("/todos/:id", async (req, res) => {
  const { rowCount } = await pool.query("DELETE FROM todos WHERE id = $1", [
    req.params.id,
  ]);
  if (!rowCount) return res.status(404).json({ error: "not found" });
  res.status(204).end();
});

initDb()
  .then(() => app.listen(PORT, () => console.log(`Listening on :${PORT} (version ${VERSION})`)))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
