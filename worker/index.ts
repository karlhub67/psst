import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { handleApi, type Env } from "./lib/api";

const app = new Hono<{ Bindings: Env & { ASSETS: Fetcher } }>();

app.use("/api/*", secureHeaders());
app.all("/api/*", (c) => handleApi(c.req.raw, c.env));

// Link previews. When a gift link is pasted into a chat app, the app's crawler asks for the page to build a preview card.
// It gets a generic "secret gift" image and text only: no database lookup, so nothing about the gift, sender or
// recipient can leak through a preview. Everybody else gets the normal app.
const CRAWLER = /facebookexternalhit|facebot|twitterbot|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|pinterest|skypeuripreview|viber|embedly|redditbot|googlebot|bingbot/i;
const preview = (origin: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>A secret gift is waiting</title>
<meta name="robots" content="noindex,nofollow">
<meta property="og:type" content="website"><meta property="og:site_name" content="Psst!">
<meta property="og:title" content="Someone sent you a secret gift 🎁"><meta property="og:description" content="Tap to open it.">
<meta property="og:image" content="${origin}/og-gift.png"><meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Someone sent you a secret gift 🎁">
<meta name="twitter:description" content="Tap to open it."><meta name="twitter:image" content="${origin}/og-gift.png">
</head><body></body></html>`;

app.get("/gift/:ref", (c) => {
  if (CRAWLER.test(c.req.header("user-agent") ?? "")) return c.html(preview(new URL(c.req.url).origin), 200, { "cache-control": "no-store" });
  return c.env.ASSETS.fetch(c.req.raw);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((_err, c) => c.json({ error: "Something went wrong" }, 500));

export default app;
