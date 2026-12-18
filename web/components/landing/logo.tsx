import Image from "next/image";
import Link from "next/link";

/** The robot mark and the HireBit wordmark ("Bit" in purple). */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={className}>
      Hire<span className="text-primary">Bit</span>
    </span>
  );
}

export function Logo({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="HireBit">
      <Image src="/brand/logo.png" alt="" width={44} height={44} priority className="[image-rendering:pixelated]" />
      <Wordmark className={`font-pixel text-3xl font-bold ${tone === "dark" ? "text-paper" : "text-ink"}`} />
    </Link>
  );
}
