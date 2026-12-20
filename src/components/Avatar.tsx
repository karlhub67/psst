import { PersonFill } from "./icons";

const tints = ["bg-blush-100 text-blush-500", "bg-lilac-100 text-lilac-500", "bg-blush-300/50 text-blush-700", "bg-white text-blush-500"];

/** Round avatar: a head-and-shoulders silhouette on a soft pink/lilac tint chosen from a seed. Original artwork. */
export default function Avatar({ seed = "", className = "h-12 w-12" }: { seed?: string; className?: string }) {
  let n = 0;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span aria-hidden="true" className={`relative inline-block shrink-0 overflow-hidden rounded-full ring-1 ring-blush-300/60 ${tints[n % tints.length]} ${className}`}>
      <span className="absolute inset-x-[14%] bottom-[-6%] top-[14%]"><PersonFill /></span>
    </span>
  );
}
