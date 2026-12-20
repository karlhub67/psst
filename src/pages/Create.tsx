import type { ReactNode } from "react";
import PageBar from "../components/PageBar";
import PostComposer from "../components/PostComposer";
import StoryEditor from "../components/StoryEditor";
import { BookIcon, GiftIcon, NoteIcon, PencilIcon, TextIcon } from "../components/icons";
import { navigate, useSearch } from "../lib/router";
import { loadDraft } from "../lib/draft";
import Send from "./Send";

function Choice({ to, icon, title, text, badge }: { to: string; icon: ReactNode; title: string; text: string; badge?: string }) {
  return (
    <button type="button" onClick={() => navigate(to)} className="press group flex w-full items-center gap-4 rounded-3xl border border-blush-100 bg-white p-4 text-left shadow-card transition duration-300 hover:-translate-y-0.5 hover:border-blush-300 hover:shadow-lift">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-blush-100 text-blush-700 transition-colors group-hover:bg-lilac-100">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl font-semibold text-blush-700">{title}</span>
        <span className="block text-sm text-ink/70">{text}</span>
        {badge && <span className="mt-1 inline-block rounded-full bg-lilac-100 px-2 py-0.5 text-xs font-semibold text-lilac-500">{badge}</span>}
      </span>
    </button>
  );
}

/**
 * The Create section. First choice: Confession/Gift or Post. A Post is a Text, a Note or a Story.
 * The step is kept in the URL (?m=gift, ?m=post, ?m=post&k=story) so the back button goes up one level.
 */
export default function Create() {
  const q = new URLSearchParams(useSearch());
  const mode = q.get("m");
  const kind = q.get("k");

  if (mode === "gift") return <Send />;
  if (mode === "ultimate") return <Send ultimate />;

  if (mode === "post" && (kind === "text" || kind === "note"))
    return <div className="mx-auto max-w-xl"><PageBar title={kind === "note" ? "New note" : "New text post"} to="/send?m=post" /><div className="px-4 py-4"><PostComposer kind={kind} /></div></div>;

  if (mode === "post" && kind === "story")
    return <div className="mx-auto max-w-xl"><PageBar title="New story" to="/send?m=post" /><div className="px-4 py-4"><StoryEditor /></div></div>;

  if (mode === "post")
    return (
      <div className="mx-auto max-w-xl">
        <PageBar title="New post" to="/send" />
        <div className="space-y-3 px-4 py-4">
          <Choice to="/send?m=post&k=text" icon={<TextIcon className="h-7 w-7" />} title="Text" text="A short thought for the feed." />
          <Choice to="/send?m=post&k=note" icon={<NoteIcon className="h-7 w-7" />} title="Note" text="A note card, with an optional caption." />
          <Choice to="/send?m=post&k=story" icon={<BookIcon className="h-7 w-7" />} title="Story" text="Pages of writing, read like a book." />
        </div>
      </div>
    );

  return (
    <div className="mx-auto max-w-xl px-4 py-6">
      <h1 className="font-display text-3xl font-semibold text-blush-700">Create</h1>
      <p className="mt-1 font-script text-xl text-ink/70">What would you like to make?</p>
      <div className="mt-4 space-y-3">
        <Choice to="/send?m=gift" icon={<GiftIcon className="h-7 w-7" />} title="Confession / Gift" text="Send a secret card or gift, with an optional song." badge={loadDraft() ? "Draft in progress" : undefined} />
        <Choice to="/send?m=ultimate" icon={<GiftIcon className="h-7 w-7" />} title="Ultimate Gift" text="Photos, videos and voice notes that come out of the gift box one by one. 2 or more pages." badge={loadDraft("ultimate") ? "Draft in progress" : "New"} />
        <Choice to="/send?m=post" icon={<PencilIcon className="h-7 w-7" />} title="Post" text="Share a Text, a Note or a Story." />
      </div>
    </div>
  );
}
