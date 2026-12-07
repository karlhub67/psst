import { useState } from "react";
import Feed from "../components/Feed";
import Welcome, { seenWelcome } from "../components/Welcome";
import { useSession } from "../lib/api";

/** Home is the feed. New, logged-out visitors see the welcome screen on top first. */
export default function Home() {
  const { me, loaded } = useSession();
  const [done, setDone] = useState(false);
  const showWelcome = !done && !seenWelcome() && !me;
  return (
    <>
      <Feed />
      {showWelcome && (loaded ? <Welcome onDone={() => setDone(true)} /> : <div className="fixed inset-0 z-[60] bg-cream" />)}
    </>
  );
}
