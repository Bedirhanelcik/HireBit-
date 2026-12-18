/**
 * The resume photo. It stays in the browser: it is drawn on the page and the
 * PDF, but never sent to an agent, never scored and never saved on the server.
 */

import type { Contact } from "@/lib/cv/types";

/** Side of the stored square, in pixels: sharp at print size, small as a data URL. */
const SIDE = 360;
export const PHOTO_TYPES = "image/jpeg,image/png,image/webp";
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/** Crops the picture to a centred square and returns it as a JPEG data URL. */
export async function readPhoto(file: File): Promise<string> {
  if (!PHOTO_TYPES.split(",").includes(file.type)) throw new Error("type");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("size");
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.88);
}

/** The contact as it may leave the browser. */
export function withoutPhoto<T extends Contact>(contact: T): Omit<T, "photo"> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { photo, ...rest } = contact;
  return rest;
}
