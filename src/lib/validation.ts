import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";

export function noNulString(message = "输入包含非法字符") {
  return z.string().regex(/^[^\0]*$/, message);
}

export function extractZodFieldIssues(error: z.ZodError): Record<string, string> {
  const issues: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = issue.path.join(".") || "form";
    if (!issues[field]) {
      issues[field] = issue.message;
    }
  }
  return issues;
}

export type ParseJsonResult =
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse };

export function parsePositiveIntId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > 2_147_483_647) {
    return null;
  }
  return value;
}

export async function parseJsonBody(request: NextRequest): Promise<ParseJsonResult> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "请求体格式无效", issues: { form: "请求体格式无效" } },
        { status: 400 }
      ),
    };
  }
}

const UNSAFE_URL_CHARS_REGEX = /[\u0000-\u001f\u007f\s\u200e\u200f\u202a-\u202e\u2066-\u2069\\]/;

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || UNSAFE_URL_CHARS_REGEX.test(raw)) {
    return false;
  }
  if (!/^https?:\/\//i.test(raw)) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "169.254.169.254" || host === "metadata.google.internal") {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
