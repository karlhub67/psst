import { GiftArt, designs } from "../components/gifts";
import { focusSearch } from "../components/HeaderSearch";
import { Button, ButtonLink, Card, HeartIcon, Sparkle } from "../components/ui";
import { Link } from "../lib/router";

const steps = [
  ["1", "Write it", "Tell us who it's for and write your message, a crush, a thank-you, or a birthday wish."],
  ["2", "Wrap it", "Pick a gift design, add an optional clue, and choose how it gets delivered."],
  ["3", "Share or hide", "Send a private link, deliver to a Psst! inbox, or let them discover it by search."],
  ["4", "They open it", "The recipient unwraps the gift, reads the letter, and can reply anonymously."],
];
const why = [
  ["No account needed", "Send and open gifts as a guest. Accounts are optional and only add an inbox and history."],
  ["Private by default", "Gifts go out by private link. Searchable delivery is opt-in."],
  ["Hidden until you choose", "Recipients don't see your username or profiles unless you decide to reveal yourself."],
  ["Block, report, delete", "Every conversation can be ended, blocked, or reported."],
];
const faqs = [
  ["Is Psst! really anonymous?", "Recipients won't see who you are unless you reveal yourself. Anonymous to the recipient doesn't mean invisible to the service or its infrastructure providers; the Privacy Policy will explain this."],
  ["Do I need an account?", "No. Guests can send and open gifts using private links. An account adds an inbox, sent history, and conversations."],
  ["How does searching work?", "A sender can opt in to keyword discovery. Searching only shows a generic mystery-gift card. Opening it still needs a private link, a claim code from the sender, or the right account."],
  ["Can someone open a message just by guessing a keyword?", "No. A keyword match alone never reveals a message."],
  ["What can't I send?", "Threats, harassment, doxxing, blackmail, impersonation, stalking, and other harmful content. See the Community Guidelines."],
];

export default function Home() {
  return (
    <>
      <section className="relative mx-auto max-w-6xl overflow-hidden px-4 pb-12 pt-10 text-center sm:pt-16">
        <Sparkle className="absolute left-6 top-10 h-6 w-6 text-amber-300" />
        <Sparkle className="absolute right-10 top-24 h-5 w-5 text-lilac-300" delay={1} />
        <Sparkle className="absolute bottom-20 left-12 h-4 w-4 text-blush-300" delay={2} />
        <p className="font-display text-xl italic text-blush-700">Send a secret. Discover a surprise.</p>
        <h1 className="mx-auto mt-3 max-w-2xl font-display text-4xl font-bold leading-tight sm:text-6xl">
          Someone has something to tell you.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-ink/75">Send a little mystery. Receive a little surprise.</p>
        <GiftArt design="heart-envelope" className="a-float mx-auto mt-8 h-52 w-52 drop-shadow-xl sm:h-64 sm:w-64" />
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <ButtonLink to="/send">Send a Secret</ButtonLink>
          <ButtonLink to="/inbox" variant="outline">Open My Inbox</ButtonLink>
        </div>
        <p className="mt-4 text-sm text-ink/70">
          No account? <Link to="/send" className="font-semibold text-blush-700 underline">Continue as guest</Link>
        </p>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="text-center font-display text-3xl text-blush-700">How It Works</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([n, t, d]) => (
            <li key={n}>
              <Card className="h-full">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-blush-100 font-bold text-blush-700">{n}</span>
                <h3 className="mt-3 font-display text-xl">{t}</h3>
                <p className="mt-1 text-sm text-ink/75">{d}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-white/50 py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center font-display text-3xl text-blush-700">Send a Mystery Gift</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-ink/75">Choose a design that fits the moment.</p>
          <ul className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {designs.map((d) => (
              <li key={d.id} className="rounded-3xl border border-blush-100 bg-white p-3 text-center">
                <GiftArt design={d.id} className="mx-auto h-24 w-24" />
                <p className="mt-1 text-xs font-medium">{d.name}</p>
              </li>
            ))}
          </ul>
          <div className="mt-8 text-center"><ButtonLink to="/send">Start a gift</ButtonLink></div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-12 md:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl text-blush-700">Discover Anonymous Messages</h2>
          <p className="mt-3 text-ink/75">
            Think someone wrote you a letter? Search your name, a hobby, or a keyword like your school or workplace.
            If a sender opted in, you'll see a mystery gift waiting. To open it you'll still need a private link,
            a claim code from the sender, or the right account.
          </p>
          <div className="mt-5"><Button variant="outline" onClick={focusSearch}>Search for a gift</Button></div>
        </div>
        <Card className="text-center">
          <GiftArt design="mystery-package" className="a-float mx-auto h-36 w-36" />
          <p className="mt-2 font-display text-xl">A mystery message was found!</p>
          <p className="text-sm text-ink/60">Only a generic card is shown. Nothing private is revealed.</p>
        </Card>
      </section>

      <section className="bg-white/50 py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center font-display text-3xl text-blush-700">Why Psst!</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {why.map(([t, d]) => (
              <li key={t}>
                <Card className="h-full">
                  <HeartIcon className="h-5 w-5 text-blush-500" />
                  <h3 className="mt-2 font-semibold">{t}</h3>
                  <p className="mt-1 text-sm text-ink/75">{d}</p>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-4 py-12">
        <h2 className="text-center font-display text-3xl text-blush-700">Frequently Asked Questions</h2>
        <div className="mt-6 space-y-3">
          {faqs.map(([q, a]) => (
            <details key={q} className="group rounded-2xl border border-blush-100 bg-white px-5 py-3">
              <summary className="min-h-11 cursor-pointer list-none py-2 font-semibold marker:content-none">{q}</summary>
              <p className="pb-2 text-sm text-ink/75">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
