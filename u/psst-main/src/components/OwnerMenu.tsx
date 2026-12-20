import { useEffect, useRef, useState } from "react";
import { DotsIcon, PencilIcon, TrashIcon } from "./icons";

/** The three-dot button on your own post or story. Opens a small menu with Edit and Delete. */
export default function OwnerMenu({ label, onEdit, onDelete }: { label: string; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  const item = "press flex min-h-11 w-full items-center gap-2 px-4 text-left text-sm font-semibold hover:bg-blush-50";
  return (
    <div ref={box} className="relative shrink-0" data-noswipe>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={label}
        className="press grid h-10 w-10 place-items-center rounded-full text-ink/50 hover:bg-blush-100 hover:text-blush-700"><DotsIcon className="h-5 w-5" /></button>
      {open && (
        <div role="menu" className="a-pop absolute right-0 top-11 z-30 w-36 overflow-hidden rounded-2xl border border-blush-100 bg-white py-1 shadow-xl">
          <button type="button" role="menuitem" className={`${item} text-ink`} onClick={() => { setOpen(false); onEdit(); }}><PencilIcon className="h-4 w-4" />Edit</button>
          <button type="button" role="menuitem" className={`${item} text-red-700`} onClick={() => { setOpen(false); onDelete(); }}><TrashIcon className="h-4 w-4" />Delete</button>
        </div>
      )}
    </div>
  );
}
