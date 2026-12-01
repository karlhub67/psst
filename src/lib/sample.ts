// SAMPLE DATA ONLY (Phase 1). Nothing here comes from a backend.
import type { DesignId } from "../components/gifts";

export const categories = [
  "Secret Crush", "Unspoken Words", "Birthday Surprise", "Just Because",
  "Friendship", "Appreciation", "Mystery Message",
];

export const inboxSample = [
  { id: "i1", title: "A Mystery Gift", preview: "Someone has a message for you…", time: "2m ago", unread: true, design: "pink-box" as DesignId },
  { id: "i2", title: "A Secret Message", preview: "You're amazing!", time: "1h ago", unread: true, design: "heart-envelope" as DesignId },
  { id: "i3", title: "A Little Surprise", preview: "It's okay to be yourself.", time: "1d ago", unread: false, design: "mystery-package" as DesignId },
];

export const sentSample = [
  { id: "s1", to: "Maria S.", status: "Opened", replies: 2, time: "3d ago", design: "rose-letter" as DesignId, via: "Private link" },
  { id: "s2", to: "Jon D.", status: "Not opened yet", replies: 0, time: "5d ago", design: "purple-box" as DesignId, via: "Searchable gift" },
];

export const chatsSample = [
  { id: "c1", name: "Anonymous Sender", last: "You're so kind!", time: "8:29 PM", unread: 1 },
  { id: "c2", name: "Anonymous Sender", last: "Thank you for replying.", time: "Mon", unread: 0 },
];

export const archiveSample = [
  { id: "a1", title: "Happy birthday note", preview: "Hope your day is full of small joys…", time: "Oct 12", design: "white-envelope" as DesignId },
];

export const searchableSample = [
  { id: "m1", keywords: ["bsit", "music", "basketball", "maria", "section"], design: "pink-box" as DesignId },
  { id: "m2", keywords: ["anime", "gaming", "coffee", "photography"], design: "purple-box" as DesignId },
  { id: "m3", keywords: ["bsit", "college", "nursing"], design: "heart-envelope" as DesignId },
];

export const SAMPLE_CLAIM_CODE = "PSST-DEMO";
