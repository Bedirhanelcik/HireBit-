import { NextResponse } from "next/server";

export function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

export const NO_SESSION = "Tarayıcı oturumu açılamadı. Sayfayı yenileyip tekrar dene.";
