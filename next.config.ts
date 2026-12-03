import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * O jogo Apocalipse Z mora em public/zumbi (arquivos estáticos, fora do React).
 * Ele não passa pelo proxy.ts (que usa nonce), então recebe aqui a sua própria CSP.
 * O único script inline do jogo é o importmap; o hash dele é calculado no build,
 * então editar o index.html do jogo não quebra nada.
 */
function hashImportmapDoJogo(): string {
  try {
    const html = readFileSync(path.join(process.cwd(), "public", "zumbi", "index.html"), "utf8");
    const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    if (!m) return "";
    return `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`;
  } catch {
    return "";
  }
}

const cspJogo = [
  "default-src 'self'",
  `script-src 'self' ${hashImportmapDoJogo()}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    serverActions: {
      bodySizeLimit: "64kb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      { source: "/zumbi", destination: "/zumbi/index.html", permanent: false },
      { source: "/jogo", destination: "/zumbi/index.html", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/zumbi/:path*",
        headers: [
          { key: "Content-Security-Policy", value: cspJogo },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
      {
        // o service worker do jogo precisa sempre da versão nova
        source: "/zumbi/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default nextConfig;
