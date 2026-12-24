import { useEffect, type ComponentType } from "react";
import Layout from "./components/Layout";
import { ButtonLink } from "./components/ui";
import { refreshMe } from "./lib/api";
import { usePath } from "./lib/router";
import Auth from "./pages/Auth";
import Chat from "./pages/Chat";
import { Archive, Inbox, Sent } from "./pages/Dashboard";
import Gift from "./pages/Gift";
import Home from "./pages/Home";
import Legal from "./pages/Legal";
import Messages from "./pages/Messages";
import Owner from "./pages/Owner";
import Profile from "./pages/Profile";
import Search from "./pages/Search";
import Settings from "./pages/Settings";
import UserProfile from "./pages/UserProfile";
import Create from "./pages/Create";

const routes: Record<string, ComponentType> = {
  "/": Home,
  "/login": () => <Auth mode="login" />,
  "/register": () => <Auth mode="register" />,
  "/send": Create,
  "/create": Create,
  "/inbox": Inbox,
  "/sent": Sent,
  "/messages": Messages,
  "/chats": Messages,
  "/search": Search,
  "/archive": Archive,
  "/profile": Profile,
  "/settings": Settings,
  "/owner": Owner,
  "/terms": () => <Legal slug="terms" />,
  "/privacy": () => <Legal slug="privacy" />,
  "/guidelines": () => <Legal slug="guidelines" />,
  "/cookies": () => <Legal slug="cookies" />,
  "/reporting": () => <Legal slug="reporting" />,
};

function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="font-display text-4xl text-blush-700">Nothing here</h1>
      <p className="mt-2 text-ink/70">This page doesn't exist.</p>
      <div className="mt-6"><ButtonLink to="/">Back home</ButtonLink></div>
    </div>
  );
}

export default function App() {
  const path = usePath();
  useEffect(() => { void refreshMe(); }, []);
  const dyn = path.match(/^\/(gift|chat|story|u)\/([^/]+)$/);
  let page;
  if (dyn) {
    const r = decodeURIComponent(dyn[2]);
    page = dyn[1] === "gift" ? <Gift key={r} giftRef={r} /> : dyn[1] === "u" ? <UserProfile key={r} username={r} /> : dyn[1] === "story" ? <Home key={r} storyId={r} /> : <Chat key={r} giftRef={r} />;
  } else {
    const Page = routes[path] ?? NotFound;
    page = <Page />;
  }
  return <Layout>{page}</Layout>;
}
