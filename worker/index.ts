import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";

// Bindings (D1, secrets) are added in later phases.
type Bindings = Record<string, never>;

const app = new Hono<{ Bindings: Bindings }>();

app.use("/api/*", secureHeaders());

app.get("/api/health", (c) => c.json({ ok: true, service: "psst" }));

app.notFound((c) => c.json({ error: "Not found" }, 404));

app.onError((_err, c) => {
  // Never leak stack traces or internals to clients.
  return c.json({ error: "Something went wrong" }, 500);
});

export default app;
