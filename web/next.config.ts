import path from "node:path";

import type { NextConfig } from "next";

/**
 * The Supabase project host, derived from the public URL so the allow-list
 * cannot drift from the project actually in use. Left empty in environments
 * where the variable is absent (CI type checks), which simply allows no
 * remote images rather than failing the build.
 */
function supabaseImageHost(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!raw) return null;
  try {
    return new URL(raw).hostname;
  } catch {
    return null;
  }
}

const host = supabaseImageHost();

const nextConfig: NextConfig = {
  turbopack: {
    /**
     * Pin the workspace root. Without it, Turbopack walks upward, finds an
     * unrelated lockfile in the user's home directory and warns that it is
     * outside the repository.
     */
    root: path.resolve(import.meta.dirname),
  },

  images: {
    // Company logos and avatars live in public Supabase Storage buckets. Only
    // that host is permitted: an open image allow-list turns the optimizer
    // into a proxy anyone can point anywhere.
    remotePatterns: host
      ? [{ protocol: "https", hostname: host, pathname: "/storage/v1/object/public/**" }]
      : [],
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // The app never needs to be framed; this blocks clickjacking of the
          // authenticated surface.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Nothing here uses these; denying them keeps a compromised
          // dependency from asking.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
