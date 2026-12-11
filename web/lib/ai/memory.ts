/**
 * What the agents remember about a visitor (GET/DELETE /v1/memories). Server
 * only: the user id comes from the verified session, never from the browser.
 */

import { aiServiceConfigured, serverEnv } from "@/lib/env";

export interface Memory {
  id: string;
  content: string;
  category: string;
  updated_at: string;
}

async function call(path: string, method: "GET" | "DELETE"): Promise<Response | null> {
  if (!aiServiceConfigured()) return null;
  const env = serverEnv();
  try {
    return await fetch(`${env.AI_SERVICE_URL.replace(/\/+$/, "")}${path}`, {
      method,
      headers: { authorization: `Bearer ${env.AI_SERVICE_TOKEN}` },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

/** Null when memory is unavailable, which the page says rather than hiding. */
export async function listMemories(userId: string): Promise<Memory[] | null> {
  const response = await call(`/v1/memories?user_id=${encodeURIComponent(userId)}`, "GET");
  if (!response?.ok) return null;
  const body = (await response.json()) as { memories: Memory[] };
  return body.memories;
}

export async function deleteMemory(userId: string, memoryId: string): Promise<boolean> {
  const response = await call(
    `/v1/memories/${encodeURIComponent(memoryId)}?user_id=${encodeURIComponent(userId)}`,
    "DELETE",
  );
  return response?.status === 204;
}
