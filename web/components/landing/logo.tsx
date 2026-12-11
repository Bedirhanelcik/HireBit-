import Image from "next/image";
import Link from "next/link";

export function Logo({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="CV.AI ana sayfa">
      <Image src="/brand/logo.png" alt="" width={44} height={44} priority className="[image-rendering:pixelated]" />
      <span className={`font-pixel text-3xl font-bold ${tone === "dark" ? "text-paper" : "text-ink"}`}>
        CV.<span className="text-primary">AI</span>
      </span>
    </Link>
  );
}
