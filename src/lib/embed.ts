/**
 * Converte links de YouTube, Vimeo ou Google Drive em endereço de player.
 * Qualquer outro domínio é recusado (o CSP também bloqueia).
 */
export function toEmbedUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");

  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const id = url.pathname.startsWith("/shorts/")
      ? url.pathname.split("/")[2]
      : url.pathname.startsWith("/embed/")
        ? url.pathname.split("/")[2]
        : url.searchParams.get("v");
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "youtu.be") {
    const id = url.pathname.slice(1);
    return /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = url.pathname.split("/").filter(Boolean).pop();
    return id && /^\d{5,12}$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
  }
  if (host === "drive.google.com") {
    const match = url.pathname.match(/\/file\/d\/([\w-]{10,80})/);
    return match ? `https://drive.google.com/file/d/${match[1]}/preview` : null;
  }
  return null;
}

/** Post ou Reels do Instagram → endereço de incorporação oficial. */
export function toInstagramEmbed(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^www\./, "");
  if (host !== "instagram.com") return null;
  const m = url.pathname.match(/^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]{5,40})/);
  if (!m) return null;
  const kind = m[1] === "reels" ? "reel" : m[1];
  return `https://www.instagram.com/${kind}/${m[2]}/embed`;
}
