import Link from "next/link";

import { Mascot } from "@/components/pixel/mascot";

export function Logo({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="CV.AI ana sayfa">
      <span className={tone === "dark" ? "rounded-sm bg-paper p-0.5" : undefined}>
        <Mascot size={40} idle={false} label="" />
      </span>
      <span className={`font-pixel text-3xl font-bold ${tone === "dark" ? "text-paper" : "text-ink"}`}>
        CV.<span className="text-primary">AI</span>
      </span>
    </Link>
  );
}
