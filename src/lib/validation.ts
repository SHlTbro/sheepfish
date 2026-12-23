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
