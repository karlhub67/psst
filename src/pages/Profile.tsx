import { useEffect, useState, type ReactNode } from "react";
import Gate from "../components/Gate";
import { FollowListModal } from "../components/PeopleList";
import PostedList from "../components/PostedList";
import { GiftArt, type DesignId } from "../components/gifts";
import { GearIcon, LinesIcon, LinkIcon, LockIcon, PencilIcon, UserIcon } from "../components/icons";
import { Button, ButtonLink, Card, HeartIcon, Modal, SelectField, Sparkle, TextArea, TextField, Toggle } from "../components/ui";
import { ago, api, ApiError, refreshMe, useLoad, type Me } from "../lib/api";
import { Link, navigate } from "../lib/router";
import { toJpeg } from "../lib/photo";
import { nicknameError, validSocialUrl } from "../lib/validate";

const GENDERS = ["Prefer not to say", "Female", "Male", "Non-binary", "Other"];
const tabs = ["All", "Sent", "Received", "Posted", "Links"] as const;
type Tab = (typeof tabs)[number];

export default function Profile() {
  return <Gate title="My Profile">{(me) => <View me={me} />}</Gate>;
}

function View({ me }: { me: Me }) {
  const [tab, setTab] = useState<Tab>("All");
  const [editing, setEditing] = useState(false);
  const [photos, setPhotos] = useState(false);
  const [list, setList] = useState<"" | "followers" | "following">("");
  const stats = useLoad<{ sent: number; received: number; chats: number; following: number; followers: number; stories: number }>("/api/me/stats");
  const num = (n?: number) => (n === undefined ? "–" : String(n));
  const links = [["Facebook", me.facebook], ["Instagram", me.instagram], ["TikTok", me.tiktok]].filter(([, v]) => v);

  return (
    <div className="mx-auto max-w-2xl pb-6">
      {/* cover banner */}
      <div className="relative h-36 overflow-hidden bg-gradient-to-br from-blush-300 via-blush-100 to-lilac-300 sm:mx-4 sm:mt-4 sm:h-48 sm:rounded-3xl" aria-hidden="true">
        {me.cover ? <img src={me.cover} alt="" className="absolute inset-0 h-full w-full object-cover" /> : (
          <>
            <Sparkle className="absolute left-[12%] top-[22%] h-6 w-6 text-white/80" />
            <Sparkle className="absolute right-[18%] top-[16%] h-8 w-8 text-amber-300" delay={0.6} />
            <Sparkle className="absolute bottom-[26%] left-[44%] h-5 w-5 text-lilac-500/60" delay={1.1} />
            <HeartIcon className="absolute bottom-6 right-[10%] h-9 w-9 rotate-12 text-white/60" />
            <HeartIcon className="absolute left-[30%] top-8 h-5 w-5 -rotate-12 text-blush-500/50" />
          </>
        )}
      </div>

      <div className="px-4">
        {/* avatar with edit badge */}
        <div className="-mt-14 flex justify-center">
          <div className="relative">
            {me.avatar ? (
              <img src={me.avatar} alt="" className="h-28 w-28 rounded-full object-cover shadow-lg ring-4 ring-cream" />
            ) : (
              <span className="grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-blush-500 to-lilac-500 font-display text-5xl text-white shadow-lg ring-4 ring-cream" aria-hidden="true">
                {me.displayName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <button type="button" aria-label="Change profile photo and cover photo" onClick={() => setPhotos(true)}
              className="absolute bottom-0 right-0 grid h-9 w-9 place-items-center rounded-full bg-white text-blush-700 shadow-md ring-2 ring-blush-100">
              <PencilIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="mt-3 text-center">
          <h1 className="font-display text-3xl">{me.displayName}</h1>
          <p className="text-sm text-ink/60">@{me.username}</p>
        </div>

        {/* stats: Following, Followers, and a third number that flickers between Send and Stories */}
        <div className="mx-auto mt-4 grid max-w-xs grid-cols-3 divide-x divide-blush-100 text-center">
          <button type="button" onClick={() => setList("following")} className="press px-2" aria-label={`Following ${num(stats.data?.following)}. See who you follow`}>
            <span className="block text-lg font-bold text-blush-700">{num(stats.data?.following)}</span>
            <span className="block text-xs text-ink/60">Following</span>
          </button>
          <button type="button" onClick={() => setList("followers")} className="press px-2" aria-label={`Followers ${num(stats.data?.followers)}. See your followers`}>
            <span className="block text-lg font-bold text-blush-700">{num(stats.data?.followers)}</span>
            <span className="block text-xs text-ink/60">Followers</span>
          </button>
          <FlickerStat sent={stats.data?.sent} stories={stats.data?.stories} />
        </div>

        {/* buttons */}
        <div className="mt-5 flex gap-2">
          <Button className="flex-1" onClick={() => setEditing(true)}><PencilIcon className="h-4 w-4" /> Edit profile</Button>
          <ButtonLink to="/send?m=gift" variant="outline" className="flex-1">Send a secret</ButtonLink>
          <Link to="/settings" aria-label="Settings" className="press grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-blush-300 bg-white/70 text-blush-700 hover:bg-blush-100"><GearIcon className="h-5 w-5" /></Link>
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink/60"><LockIcon className="h-3.5 w-3.5" /> People can see your nickname, bio and hobbies, and your social links if they are on. Gender and photos stay private.</p>

        {/* tabs */}
        <div role="tablist" aria-label="Profile sections" className="mt-5 flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${tab === t ? "bg-blush-100 text-blush-700" : "text-ink/70 hover:bg-blush-100/60"}`}>{t}</button>
          ))}
        </div>

        <div className="mt-4 space-y-4" role="tabpanel">
          {tab === "All" && <Glance me={me} onEdit={() => setEditing(true)} />}
          {tab === "All" && links.length > 0 && <LinkCard links={links} />}
          {tab === "Links" && (links.length ? <LinkCard links={links} /> : <Empty text="No social links yet. Add them with Edit profile." />)}
          {tab === "Sent" && <GiftList path="/api/sent" empty="You haven't sent a gift from this account yet." open={(i) => `/chat/${i.id}`} line={(i) => `To ${i.to ?? ""}`} />}
          {tab === "Posted" && <PostedList username={me.username} />}
          {tab === "Received" && <GiftList path="/api/inbox" empty="Nothing here yet. Gifts sent to your username show up here." open={(i) => `/gift/${i.id}`} line={(i) => i.title ?? ""} />}
        </div>
      </div>

      {editing && <EditForm me={me} onClose={() => setEditing(false)} />}
      {list && <FollowListModal username={me.username} kind={list} onClose={() => setList("")} />}
      {photos && <PhotoModal me={me} onClose={() => setPhotos(false)} />}
    </div>
  );
}

/** The third profile number. It flickers: Send for a few seconds, then Stories, and back. Tap it to switch right away. */
function FlickerStat({ sent, stories }: { sent?: number; stories?: number }) {
  const [showStories, setShowStories] = useState(false);
  useEffect(() => {
    const t = window.setInterval(() => setShowStories((v) => !v), 3000);
    return () => window.clearInterval(t);
  }, []);
  const n = showStories ? stories : sent;
  return (
    <button type="button" onClick={() => setShowStories((v) => !v)} className="press px-2" aria-label={`Send ${sent ?? 0}, Stories ${stories ?? 0}. Tap to switch`}>
      <span key={showStories ? "s" : "t"} className="a-fade block">
        <span className="block text-lg font-bold text-blush-700">{n === undefined ? "–" : n}</span>
        <span className="block text-xs text-ink/60">{showStories ? "Stories" : "Send"}</span>
      </span>
    </button>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-blush-300 p-6 text-center text-sm text-ink/70">{text}</p>;
}

function Glance({ me, onEdit }: { me: Me; onEdit: () => void }) {
  const rows: { icon: ReactNode; label: string; value: string }[] = [
    { icon: <UserIcon className="h-5 w-5" />, label: "Gender", value: me.gender },
    { icon: <HeartIcon className="h-5 w-5" />, label: "Hobbies", value: me.hobbies },
    { icon: <LinesIcon className="h-5 w-5" />, label: "Bio", value: me.bio },
  ];
  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl">At a glance</h2>
        <button type="button" onClick={onEdit} className="rounded-full px-3 py-1.5 text-sm font-semibold text-blush-700 hover:bg-blush-100">Edit</button>
      </div>
      <ul className="mt-3 space-y-3">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start gap-3">
            <span className="mt-0.5 text-blush-500">{r.icon}</span>
            <span className="min-w-0">
              <span className="block text-xs text-ink/60">{r.label}</span>
              {r.value ? <span className="block break-words text-sm">{r.value}</span> : <span className="block text-sm text-ink/40">Not added yet</span>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function LinkCard({ links }: { links: string[][] }) {
  return (
    <Card>
      <h2 className="font-display text-xl">Social links</h2>
      <ul className="mt-3 space-y-3">
        {links.map(([name, url]) => (
          <li key={name} className="flex items-start gap-3">
            <span className="mt-0.5 text-blush-500"><LinkIcon className="h-5 w-5" /></span>
            <span className="min-w-0"><span className="block text-xs text-ink/60">{name}</span><span className="block break-all text-sm">{url}</span></span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

type Row = { id: string; design: DesignId; time: number; to?: string; title?: string };
function GiftList({ path, empty, open, line }: { path: string; empty: string; open: (i: Row) => string; line: (i: Row) => string }) {
  const r = useLoad<{ items: Row[] }>(path);
  if (r.loading) return <p className="text-sm text-ink/70">Loading…</p>;
  if (!r.data) return <p role="alert" className="text-sm font-medium text-red-700">{r.error}</p>;
  if (r.data.items.length === 0) return <Empty text={empty} />;
  return (
    <ul className="space-y-2">
      {r.data.items.slice(0, 20).map((i) => (
        <li key={i.id}>
          <Link to={open(i)} className="press block">
            <Card className="flex items-center gap-3 hover:border-blush-300">
              <GiftArt design={i.design} className="h-12 w-12 shrink-0" />
              <span className="min-w-0 flex-1 truncate font-medium">{line(i)}</span>
              <span className="text-xs text-ink/60">{ago(i.time)}</span>
            </Card>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The pencil on the profile photo: pick a profile photo and a cover photo from the gallery. Photos are shrunk on the phone first, and only you can see them. */
function PhotoModal({ me, onClose }: { me: Me; onClose: () => void }) {
  const [busy, setBusy] = useState<"" | "avatar" | "cover">("");
  const [err, setErr] = useState("");
  const pick = async (kind: "avatar" | "cover", file: File | undefined) => {
    if (!file) return;
    setErr(""); setBusy(kind);
    try {
      const data = kind === "avatar" ? await toJpeg(file, 400, 400, 150_000) : await toJpeg(file, 1200, 400, 400_000);
      await api(`/api/me/photo/${kind}`, { method: "POST", body: { data } });
      await refreshMe();
    } catch (x) { setErr(x instanceof Error ? x.message : "Couldn't save that photo."); }
    finally { setBusy(""); }
  };
  const remove = async (kind: "avatar" | "cover") => {
    setErr(""); setBusy(kind);
    try { await api(`/api/me/photo/${kind}`, { method: "DELETE" }); await refreshMe(); }
    catch (x) { setErr(x instanceof Error ? x.message : "Couldn't remove it."); }
    finally { setBusy(""); }
  };
  const row = (kind: "avatar" | "cover", title: string, src: string) => (
    <div className="space-y-2">
      <p className="font-semibold">{title}</p>
      {kind === "avatar" ? (
        src ? <img src={src} alt="" className="mx-auto h-24 w-24 rounded-full object-cover" />
          : <span className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-blush-500 to-lilac-500 font-display text-4xl text-white" aria-hidden="true">{me.displayName.slice(0, 1).toUpperCase()}</span>
      ) : (
        src ? <img src={src} alt="" className="h-24 w-full rounded-2xl object-cover" /> : <span className="block h-24 w-full rounded-2xl bg-gradient-to-br from-blush-300 via-blush-100 to-lilac-300" aria-hidden="true" />
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <label className={`press inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border-2 border-blush-300 bg-white/70 px-5 text-sm font-semibold text-blush-700 hover:bg-blush-100 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-blush-700 ${busy ? "pointer-events-none opacity-50" : ""}`}>
          {busy === kind ? "Saving…" : src ? "Change photo" : "Choose photo"}
          <input type="file" accept="image/*" className="sr-only" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(kind, f); }} />
        </label>
        {src && <Button variant="ghost" disabled={!!busy} onClick={() => remove(kind)}>Remove</Button>}
      </div>
    </div>
  );
  return (
    <Modal title="Profile photos" onClose={onClose}>
      {row("avatar", "Profile photo", me.avatar)}
      {row("cover", "Cover photo", me.cover)}
      <p className="flex items-start gap-1.5 text-xs text-ink/60"><LockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Pick a photo from your gallery. Only you can see your profile and photos.</p>
      {err && <p role="alert" className="text-sm font-medium text-red-700">{err}</p>}
      <Button onClick={onClose}>Done</Button>
    </Modal>
  );
}

function EditForm({ me, onClose }: { me: Me; onClose: () => void }) {
  const [d, setD] = useState({ displayName: me.displayName, gender: me.gender, hobbies: me.hobbies, bio: me.bio, facebook: me.facebook, instagram: me.instagram, tiktok: me.tiktok, showLinks: me.showLinks });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((p) => ({ ...p, [k]: v }));
  const save = async () => {
    const e: Record<string, string> = {};
    if (d.displayName.trim() !== me.displayName) { const ne = nicknameError(d.displayName); if (ne) e.displayName = ne; }
    if (!validSocialUrl(d.facebook, "facebook")) e.facebook = "Use an https://facebook.com link.";
    if (!validSocialUrl(d.instagram, "instagram")) e.instagram = "Use an https://instagram.com link.";
    if (!validSocialUrl(d.tiktok, "tiktok")) e.tiktok = "Use an https://tiktok.com link.";
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try { await api("/api/me", { method: "PATCH", body: d }); await refreshMe(); onClose(); navigate("/profile", { replace: true }); }
    catch (x) { setErrs({ form: x instanceof ApiError ? x.message : "Couldn't save." }); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="Edit profile" onClose={onClose}>
      <TextField label="Nickname" value={d.displayName} onChange={(e) => set("displayName", e.target.value)} error={errs.displayName} maxLength={20} hint="8-20 characters · 3 changes a day" />
      <SelectField label="Gender" optional value={d.gender} onChange={(e) => set("gender", e.target.value)}>
        <option value="">Not set</option>
        {GENDERS.map((g) => <option key={g}>{g}</option>)}
      </SelectField>
      <TextField label="Hobbies" optional value={d.hobbies} onChange={(e) => set("hobbies", e.target.value)} maxLength={120} placeholder="e.g. Music, basketball, anime" />
      <TextArea label="Bio" optional value={d.bio} onChange={(e) => set("bio", e.target.value)} maxLength={160} />
      <TextField label="Facebook URL" optional value={d.facebook} onChange={(e) => set("facebook", e.target.value)} error={errs.facebook} inputMode="url" />
      <TextField label="Instagram URL" optional value={d.instagram} onChange={(e) => set("instagram", e.target.value)} error={errs.instagram} inputMode="url" />
      <TextField label="TikTok URL" optional value={d.tiktok} onChange={(e) => set("tiktok", e.target.value)} error={errs.tiktok} inputMode="url" />
      <Toggle label="Show social links on my profile" checked={d.showLinks} onChange={(v) => set("showLinks", v)} />
      {errs.form && <p role="alert" className="text-sm font-medium text-red-700">{errs.form}</p>}
      <div className="flex gap-3"><Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button><Button variant="ghost" onClick={onClose}>Cancel</Button></div>
    </Modal>
  );
}
