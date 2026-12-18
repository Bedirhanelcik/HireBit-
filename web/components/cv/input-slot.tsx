"use client";

/**
 * One side of the split screen: takes a file, pasted text or a pick, and
 * locks with a "tamamlandı" animation once it is in.
 */

import { AnimatePresence, motion } from "motion/react";

import { PixelCard } from "@/components/pixel/pixel-card";
import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useT } from "@/lib/i18n/client";
import { useReducedMotion } from "@/lib/motion";
import { cn } from "@/lib/utils";

export function InputSlot({
  title,
  locked,
  lockedTitle,
  lockedDetail,
  onUnlock,
  busy,
  children,
}: {
  title: string;
  locked: boolean;
  lockedTitle: string;
  lockedDetail?: React.ReactNode;
  onUnlock: () => void;
  busy?: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  return (
    <PixelCard as="section" frame={locked ? "primary" : "ink"} innerClassName={cn("flex h-full flex-col p-6", locked ? "bg-primary-soft" : "bg-paper")}>
      <h2 className="text-3xl font-bold">{title}</h2>
      <AnimatePresence mode="wait" initial={false}>
        {locked ? (
          <motion.div
            key="locked"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={reduced ? { duration: 0.15 } : { type: "spring", stiffness: 500, damping: 25 }}
            className="mt-6 flex flex-1 flex-col items-center justify-center gap-3 text-center"
          >
            <span className="grid size-16 place-items-center bg-primary text-snow">
              <PixelIcon name="lock" size={36} />
            </span>
            <p className="font-pixel text-2xl">{t("slot.done")}</p>
            <p className="font-bold">{lockedTitle}</p>
            {lockedDetail}
            <button type="button" onClick={onUnlock} className="mt-2 text-sm underline underline-offset-4">
              {t("slot.change")}
            </button>
          </motion.div>
        ) : (
          <motion.div key="open" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn("mt-4 flex flex-1 flex-col gap-4", busy && "pointer-events-none opacity-60")}>
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </PixelCard>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          type="button"
          aria-selected={value === option.value}
          onClick={() => onChange(option.value)}
          className="border-[3px] border-ink px-3 py-1 font-pixel text-sm aria-selected:bg-ink aria-selected:text-paper"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function FilePick({
  accept,
  file,
  onFile,
  hint,
}: {
  accept: string;
  file: File | null;
  onFile: (file: File | null) => void;
  hint: string;
}) {
  const t = useT();
  return (
    <label className="grid min-h-36 cursor-pointer place-items-center border-[3px] border-dashed border-ink/50 p-4 text-center hover:border-primary focus-within:border-primary">
      <input type="file" accept={accept} className="sr-only" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      <span className="flex flex-col items-center gap-2">
        <PixelIcon name="upload" size={32} />
        <span className="font-pixel font-small">{file ? file.name : t("slot.pick")}</span>
        <span className="text-sm text-muted">{hint}</span>
      </span>
    </label>
  );
}
