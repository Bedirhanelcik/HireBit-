"use client";

/**
 * Game-like drop zone (skill section 8): its frame breathes while waiting
 * (only the frame moves, so the text never goes soft), turns purple
 * and grows 3% with a whoosh when a file is over it, clicks and bursts into
 * pixels on drop, then locks as done. A wrong type shakes and bonks.
 */

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useDropzone, type FileRejection } from "react-dropzone";

import { PixelIcon } from "@/components/pixel/pixel-icon";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import { useReducedMotion } from "@/lib/motion";
import { MAX_UPLOAD_BYTES } from "@/lib/resume/upload";
import { playSound } from "@/lib/sound/sound-manager";
import { cn } from "@/lib/utils";

const ACCEPT = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};

function rejectionMessage(rejections: FileRejection[]): MessageKey {
  const code = rejections[0]?.errors[0]?.code;
  if (code === "file-too-large") return "drop.tooBig";
  if (code === "too-many-files") return "drop.tooMany";
  return "drop.wrongType";
}

function Burst() {
  const pieces = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    return { x: Math.cos(angle) * (70 + (i % 3) * 25), y: Math.sin(angle) * (50 + (i % 4) * 18), i };
  });
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      {pieces.map((p) => (
        <motion.span
          key={p.i}
          className={cn("absolute size-2.5", p.i % 2 ? "bg-primary-glow" : "bg-score-high")}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: p.x, y: p.y, opacity: 0, scale: 0.4 }}
          transition={{ duration: 0.6, ease: [0.25, 1, 0.5, 1] }}
        />
      ))}
    </span>
  );
}

export function DropZone({
  file,
  onFile,
  disabled = false,
}: {
  file: File | null;
  onFile: (file: File) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const reduced = useReducedMotion();
  const [error, setError] = useState<MessageKey | null>(null);
  const [shake, setShake] = useState(0);
  const [burst, setBurst] = useState(0);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT,
    maxFiles: 1,
    maxSize: MAX_UPLOAD_BYTES,
    disabled,
    onDragEnter: () => playSound("whoosh"),
    onDropAccepted: ([accepted]) => {
      setError(null);
      playSound("drop");
      setBurst((n) => n + 1);
      onFile(accepted);
    },
    onDropRejected: (rejections) => {
      playSound("bonk");
      setShake((n) => n + 1);
      setError(rejectionMessage(rejections));
    },
  });

  const locked = Boolean(file);
  return (
    <div>
      <div
        key={shake}
        {...getRootProps()}
        role="button"
        aria-label={locked ? t("drop.loaded", { name: file?.name ?? "" }) : t("drop.label")}
        className={cn(
          "relative grid min-h-64 cursor-pointer place-items-center border-[3px] border-dashed p-8 text-center transition-[transform,border-color,background-color] duration-200 outline-none focus-visible:outline-3 focus-visible:outline-primary-glow",
          locked ? "border-solid border-score-high bg-score-high/10" : "border-primary-glow bg-night-2 hover:bg-primary/10",
          isDragActive && "scale-[1.03] border-solid border-primary bg-primary/20",
          shake > 0 && "animate-shake",
        )}
      >
        {!locked && !isDragActive && !reduced ? (
          <span aria-hidden className="animate-frame-breathe pointer-events-none absolute -inset-[9px] border-[3px] border-primary-glow" />
        ) : null}
        <input {...getInputProps()} aria-label={t("drop.input")} />
        <AnimatePresence>{burst > 0 && !reduced ? <Burst key={burst} /> : null}</AnimatePresence>
        {locked ? (
          <div className="flex flex-col items-center gap-3">
            <span className="grid size-14 place-items-center bg-score-high text-coal">
              <PixelIcon name="check" size={36} />
            </span>
            <p className="font-pixel text-2xl">{t("drop.done")}</p>
            <p className="max-w-full truncate text-muted-dark">{file?.name}</p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <PixelIcon name="upload" size={56} className="text-primary-glow" />
            <p className="font-pixel text-3xl">{isDragActive ? t("drop.release") : t("drop.title")}</p>
            <p className="text-muted-dark">{t("drop.hint")}</p>
          </div>
        )}
      </div>
      <p role="alert" className="mt-3 min-h-6 text-score-low">
        {error ? t(error) : null}
      </p>
    </div>
  );
}
