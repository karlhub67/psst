import { useEffect, useState, type ReactNode } from "react";
import { FollowButton, FollowListModal } from "../components/PeopleList";
import PageBar from "../components/PageBar";
import PostedList from "../components/PostedList";
import { LinesIcon, LinkIcon, LockIcon } from "../components/icons";
import { Card, HeartIcon, Sparkle } from "../components/ui";
import { useLoad, useSession } from "../lib/api";
import { navigate } from "../lib/router";

type Profile = {
  username: string; nickname: string; bio: string; hobbies: string; links: { facebook: string; instagram: string; tiktok: string };
  followers: number; following: number; posted: number; isMe: boolean; iFollow: boolean; followsMe: boolean;
};
const tabs = ["Posted", "About", "Links"] as const;
type Tab = (typeof tabs)[number];

/**
 * Someone else's profile (/u/<username>): nickname, @handle, Following / Followers / Posted, a Follow button, what they posted,
 * and their social links when they chose to show them. There is no Send / Received here: those are only on your own profile.
 */
export default function UserProfile({ username }: { username: string }) {
  const { me, loaded } = useSession();
  const r = useLoad<Profile>(`/api/users/${encodeURIComponent(username)}`);
  const [tab, setTab] = useState<Tab>("Posted");
  const [list, setList] = useState<"" | "followers" | "following">("");
  const [follow, setFollow] = useState<{ iFollow: boolean; followers: number } | null>(null);

  useEffect(() => { if (r.data?.isMe) navigate("/profile", { replace: true }); }, [r.data?.isMe]);
  // Back from logging in (the Follow button sends you there when logged out): the profile reloads with your follow state.
  useEffect(() => { setFollow(null); }, [me?.id]);

  if (r.loading || !loaded) return <><PageBar title="Profile" /><p className="px-4 py-20 text-center text-ink/70">Loading…</p></>;
  if (!r.data)
    return (
      <>
        <PageBar title="Profile" />
        <div className="mx-auto max-w-md px-4 py-20 text-center">
          <HeartIcon className="mx-auto h-14 w-14 text-blush-300" />
          <p className="mt-3 text-sm text-ink/70">{r.status === 404 ? "That person isn't here." : r.error || "Couldn't load this profile."}</p>
        </div>
      </>
    );

  const p = r.data;
  const iFollow = follow?.iFollow ?? p.iFollow;
  const followers = follow?.followers ?? p.followers;
  const links = ([["Facebook", p.links.facebook], ["Instagram", p.links.instagram], ["TikTok", p.links.tiktok]] as [string, string][]).filter(([, v]) => v);
  const stat = (label: string, n: number, onClick?: () => void): ReactNode => {
    const body = (<><span className="block text-lg font-bold text-blush-700">{n}</span><span className="block text-xs text-ink/60">{label}</span></>);
    return onClick ? <button type="button" onClick={onClick} className="press px-2" aria-label={`${label} ${n}`}>{body}</button> : <div className="px-2">{body}</div>;
  };

  return (
    <div className="mx-auto max-w-2xl pb-6">
      <PageBar title="Profile" />
      <div className="relative h-32 overflow-hidden bg-gradient-to-br from-blush-300 via-blush-100 to-lilac-300 sm:mx-4 sm:mt-4 sm:h-40 sm:rounded-3xl" aria-hidden="true">
        <Sparkle className="absolute left-[12%] top-[22%] h-6 w-6 text-white/80" />
        <Sparkle className="absolute right-[18%] top-[16%] h-8 w-8 text-amber-300" delay={0.6} />
        <HeartIcon className="absolute bottom-5 right-[10%] h-9 w-9 rotate-12 text-white/60" />
      </div>
      <div className="px-4">
        <div className="relative -mt-12 flex justify-center">
          <span className="grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-blush-500 to-lilac-500 font-display text-4xl text-white shadow-lg ring-4 ring-cream" aria-hidden="true">{p.nickname.slice(0, 1).toUpperCase()}</span>
        </div>
        <div className="mt-3 text-center">
          <h1 className="break-words font-display text-3xl">{p.nickname}</h1>
          <p className="text-sm text-ink/60">@{p.username}{p.followsMe && <span className="ml-2 rounded-full bg-lilac-100 px-2 py-0.5 text-xs font-semibold text-lilac-500">Follows you</span>}</p>
        </div>

        <div className="mx-auto mt-4 grid max-w-xs grid-cols-3 divide-x divide-blush-100 text-center">
          {stat("Following", p.following, () => setList("following"))}
          {stat("Followers", followers, () => setList("followers"))}
          {stat("Posted", p.posted)}
        </div>

        <div className="mt-5 flex justify-center">
          <FollowButton username={p.username} following={iFollow} className="min-w-36" onChange={(f, n) => setFollow({ iFollow: f, followers: n })} />
        </div>

        <div role="tablist" aria-label="Profile sections" className="mt-5 flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${tab === t ? "bg-blush-100 text-blush-700" : "text-ink/70 hover:bg-blush-100/60"}`}>{t}</button>
          ))}
        </div>

        <div className="mt-4 space-y-4" role="tabpanel">
          {tab === "Posted" && <PostedList username={p.username} />}
          {tab === "About" && (
            <Card>
              <h2 className="font-display text-xl">About</h2>
              <ul className="mt-3 space-y-3">
                <li className="flex items-start gap-3"><span className="mt-0.5 text-blush-500"><HeartIcon className="h-5 w-5" /></span><span className="min-w-0"><span className="block text-xs text-ink/60">Hobbies</span>{p.hobbies ? <span className="block break-words text-sm">{p.hobbies}</span> : <span className="block text-sm text-ink/40">Not added</span>}</span></li>
                <li className="flex items-start gap-3"><span className="mt-0.5 text-blush-500"><LinesIcon className="h-5 w-5" /></span><span className="min-w-0"><span className="block text-xs text-ink/60">Bio</span>{p.bio ? <span className="block break-words text-sm">{p.bio}</span> : <span className="block text-sm text-ink/40">Not added</span>}</span></li>
              </ul>
            </Card>
          )}
          {tab === "Links" && (links.length ? (
            <Card>
              <h2 className="font-display text-xl">Social links</h2>
              <ul className="mt-3 space-y-3">
                {links.map(([name, url]) => (
                  <li key={name} className="flex items-start gap-3">
                    <span className="mt-0.5 text-blush-500"><LinkIcon className="h-5 w-5" /></span>
                    <span className="min-w-0"><span className="block text-xs text-ink/60">{name}</span>
                      <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="block break-all text-sm font-medium text-blush-700 underline">{url}</a></span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <p className="flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-blush-300 p-6 text-center text-sm text-ink/70"><LockIcon className="h-4 w-4" />No social links to show.</p>
          ))}
        </div>
      </div>
      {list && <FollowListModal username={p.username} kind={list} onClose={() => setList("")} />}
    </div>
  );
}
