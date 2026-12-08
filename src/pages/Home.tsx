import { useState } from "react";
import Feed from "../components/Feed";
import StoryReader from "../components/StoryReader";
import Welcome, { seenWelcome } from "../components/Welcome";
import { useSession } from "../lib/api";
import { useSearch } from "../lib/router";

/**
 * Home has two tabs at the top (see Layout): FYP, the feed of Text posts and Notes, and Story, the full-screen story reader.
 * The tab is /?tab=story, or a shared story link /story/:id (which opens the Story tab on that story).
 * New, logged-out visitors see the welcome screen on top first, except when they arrive on a shared story link.
 */
export default function Home({ storyId }: { storyId?: string }) {
  const { me, loaded } = useSession();
  const search = useSearch();
  const [done, setDone] = useState(false);
  const story = !!storyId || new URLSearchParams(search).get("tab") === "story";
  const showWelcome = !done && !storyId && !seenWelcome() && !me;
  return (
    <>
      {story ? <StoryReader key={storyId ?? "tab"} startId={storyId} /> : <Feed />}
      {showWelcome && (loaded ? <Welcome onDone={() => setDone(true)} /> : <div className="fixed inset-0 z-[60] bg-cream" />)}
    </>
  );
}
