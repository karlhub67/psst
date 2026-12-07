import PageBar from "../components/PageBar";
import { Notice } from "../components/ui";

type Doc = { title: string; sections: [string, string][] };

const docs: Record<string, Doc> = {
  terms: {
    title: "Terms of Service",
    sections: [
      ["Acceptable use", "Use Psst! only for lawful, respectful messages. You must be 18 or older."],
      ["Prohibited content", "Threats, harassment, doxxing, blackmail, impersonation, stalking, non-consensual intimate imagery, sexual exploitation or abuse of minors, spam, and malicious links are not allowed."],
      ["Your messages", "You are responsible for what you send. Do not send anything you would not be willing to answer for."],
      ["Anonymous messaging limits", "Anonymity toward a recipient is not a guarantee of anonymity toward the service, its hosting providers, or the law. Content may be disclosed where legally required."],
      ["Blocking, reporting and removal", "Recipients can block, end, and report conversations. We may remove harmful content and suspend or terminate accounts that break these terms."],
      ["Intellectual property", "You keep rights to what you write and give the service permission to store and display it to its intended recipient."],
      ["Availability and changes", "The service is provided as available and may change, pause, or end. These terms may be updated; continued use means acceptance."],
      ["Disputes", "Disputes are handled under the law of [APPLICABLE JURISDICTION]. Nothing here removes rights you have under law."],
      ["Contact", "[WEBSITE OWNER / LEGAL ENTITY], [CONTACT EMAIL]."],
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      ["What we collect", "Account details you provide (username, display name, optional social profile links), message content, recipient details you enter (name, birthday, hobbies, description, social links), and technical data needed to run and protect the service."],
      ["Why we collect it", "To deliver messages, let recipients find and open gifts, run conversations, prevent abuse, and keep accounts secure."],
      ["How it is protected", "Planned design: sensitive fields are encrypted by the server before storage, passwords are hashed, access tokens are stored only as hashes, and searchable keywords are stored as keyed hashes. This is server-side encryption, not end-to-end encryption, so the service can decrypt authorized content. Update this section to match the final implementation."],
      ["Service providers", "The service runs on Cloudflare (hosting, database, bot protection). Cloudflare may process connection metadata such as IP addresses to provide its service."],
      ["Social media links", "Links are stored for identification and display only. We do not scrape or message those accounts."],
      ["Retention", "Inactive messages and conversations are planned to be deleted after 180 days (configurable). You can delete messages yourself at any time."],
      ["Deletion requests", "You can delete your account in Settings or contact [PRIVACY CONTACT] to request deletion of your data."],
      ["Limits", "No system is perfectly secure. We cannot promise absolute anonymity or security."],
      ["Philippines", "If operated in the Philippines, handling should follow the Data Privacy Act of 2012 and National Privacy Commission guidance. Seek legal review."],
    ],
  },
  guidelines: {
    title: "Community Guidelines",
    sections: [
      ["Be kind", "Psst! is for crushes, thank-yous, birthday wishes and friendship. Keep it warm and respectful."],
      ["Never send", "Threats, harassment, doxxing, blackmail, impersonation, stalking, non-consensual intimate imagery, anything sexualizing minors, spam, or malicious links."],
      ["If someone says stop", "Respect it. Repeated unwanted messages may lead to blocking or removal."],
      ["Receiving something unwanted", "Block the sender, end the conversation, or report it from the chat menu."],
    ],
  },
  cookies: {
    title: "Cookie / Session Notice",
    sections: [
      ["Planned use", "Psst! plans to use one essential session cookie (Secure, HttpOnly, SameSite) only to keep registered users logged in. It will expire automatically."],
      ["What we do not plan to use", "No advertising or analytics cookies are planned. Bot protection (Cloudflare Turnstile) may set its own technical cookies or storage."],
      ["Guests", "Guest access uses private links, not accounts."],
    ],
  },
  reporting: {
    title: "Content Reporting Policy",
    sections: [
      ["How to report", "Open a conversation or gift and choose Report. Pick a reason so we can review it."],
      ["What happens next", "A restricted moderation process reviews reported content. Reviewers may access only what is needed to investigate."],
      ["Outcomes", "We may remove content, warn or suspend accounts, or share information with authorities where the law requires."],
      ["Urgent danger", "If someone is in immediate danger, contact local emergency services first."],
    ],
  },
};

export default function Legal({ slug }: { slug: keyof typeof docs }) {
  const d = docs[slug];
  return (
    <>
    <PageBar title={d.title} to="/settings" />
    <article className="mx-auto max-w-3xl px-4 py-6">
      <div>
        <Notice tone="warn">
          <strong>DRAFT, not yet legally reviewed.</strong> To complete before launch: [WEBSITE OWNER / LEGAL ENTITY], [CONTACT EMAIL], [PRIVACY CONTACT], [EFFECTIVE DATE], [APPLICABLE JURISDICTION].
        </Notice>
      </div>
      <div className="mt-6 space-y-5">
        {d.sections.map(([h, t]) => (
          <section key={h}>
            <h2 className="font-display text-xl">{h}</h2>
            <p className="mt-1 text-ink/80">{t}</p>
          </section>
        ))}
      </div>
    </article>
    </>
  );
}
