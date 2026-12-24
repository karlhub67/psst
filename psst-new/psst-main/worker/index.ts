import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { handleApi, type Env } from "./lib/api";

const app = new Hono<{ Bindings: Env & { ASSETS: Fetcher } }>();

app.use("/api/*", secureHeaders());
app.all("/api/*", (c) => handleApi(c.req.raw, c.env));

// Link previews. When a gift link is pasted into Messenger, Instagram, Facebook, TikTok, WhatsApp... the app's crawler asks for the
// page to build a preview card: a picture on top and the title "There's a surprise just for you". It gets a generic gift image and
// text only: no database lookup, so nothing about the gift, sender or recipient can leak through a preview. Everybody else gets the app.
// (Only crawler names are listed. The words "instagram", "tiktok" and "messenger" are NOT, because those apps' own in-app browsers
// carry them and real people opening the link must get the real page.)
const CRAWLER = /facebookexternalhit|facebot|meta-external|twitterbot|whatsapp|telegrambot|slackbot|slack-imgproxy|discordbot|linkedinbot|pinterest|skypeuripreview|viber|embedly|iframely|redditbot|googlebot|bingbot|applebot|tiktokspider|bytespider|vkshare|mastodon|signal-|line-poker|kakaotalk-scrap|google-inspectiontool/i;
const TITLE = "There\u2019s a surprise just for you \u{1F381}";
const preview = (origin: string, url: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>There\u2019s a surprise just for you</title>
<meta name="robots" content="noindex,nofollow">
<meta property="og:type" content="website"><meta property="og:site_name" content="Psst!"><meta property="og:url" content="${url}">
<meta property="og:title" content="${TITLE}"><meta property="og:description" content="Tap to open your secret gift.">
<meta property="og:image" content="${origin}/og-gift.png"><meta property="og:image:secure_url" content="${origin}/og-gift.png"><meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="A pink gift box with a bow">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${TITLE}">
<meta name="twitter:description" content="Tap to open your secret gift."><meta name="twitter:image" content="${origin}/og-gift.png">
</head><body></body></html>`;

app.get("/gift/:ref", (c) => {
  if (CRAWLER.test(c.req.header("user-agent") ?? "")) return c.html(preview(new URL(c.req.url).origin, c.req.url.split("?")[0]), 200, { "cache-control": "no-store" });
  return c.env.ASSETS.fetch(c.req.raw);
});

app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((_err, c) => c.json({ error: "Something went wrong" }, 500));

export default app;
