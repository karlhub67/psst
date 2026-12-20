/** Share a link or a short text: the phone's share sheet when there is one, otherwise copy it. Returns what happened, for a small toast. */
export async function shareOrCopy(data: { title?: string; text?: string; url: string }): Promise<"shared" | "copied" | "failed"> {
  try {
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share(data);
      return "shared";
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "shared"; // they closed the share sheet: nothing to report
  }
  try {
    await navigator.clipboard.writeText(data.text ? `${data.text}\n${data.url}` : data.url);
    return "copied";
  } catch { /* clipboard blocked: fall through to the old way */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = data.url; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok ? "copied" : "failed";
  } catch { return "failed"; }
}
