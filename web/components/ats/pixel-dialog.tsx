"use client";

/**
 * Modal built on the native <dialog>: showModal() makes the rest of the page
 * inert and keeps focus inside, which is what the chatbot and the panels need
 * (skill section 7). Escape calls `onClose`.
 */

import { useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

export function PixelDialog({
  open,
  onClose,
  children,
  placement = "center",
  label,
  className,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  placement?: "center" | "corner" | "right";
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={cn(
        "max-h-dvh max-w-none overflow-visible bg-transparent p-0 text-inherit backdrop:bg-ink/60",
        placement === "center" && "m-auto w-[min(36rem,calc(100vw-2rem))]",
        placement === "corner" && "mb-4 ml-4 mr-auto mt-auto w-[min(30rem,calc(100vw-2rem))] sm:mb-8 sm:ml-8",
        placement === "right" && "my-0 ml-auto mr-0 h-dvh w-[min(32rem,100vw)] backdrop:bg-ink/50",
        className,
      )}
    >
      {open ? children : null}
    </dialog>
  );
}
