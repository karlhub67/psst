import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { handleApi, type Env } from "./lib/api";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", secureHeaders());
app.all("/api/*", (c) => handleApi(c.req.raw, c.env));
app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((_err, c) => c.json({ error: "Something went wrong" }, 500));

export default app;
