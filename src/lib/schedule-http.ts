import { NextResponse } from "next/server";
import type { ScheduleMutationResult } from "@/domain/schedule";

type ScheduleMutationFailure = Extract<ScheduleMutationResult, { ok: false }>;

export function mapScheduleMutationError(result: ScheduleMutationFailure): NextResponse {
  switch (result.code) {
    case "VALIDATION_ERROR": {
      const firstIssue = Object.values(result.issues)[0] ?? "排期信息校验失败";
      return NextResponse.json(
        { error: firstIssue, code: "VALIDATION_ERROR", issues: result.issues },
        { status: 400 }
      );
    }
    case "COSTUME_NOT_FOUND":
      return NextResponse.json(
        {
          error: "所选服装套组不存在或已被删除",
          code: "COSTUME_NOT_FOUND",
          issues: { costumeId: "所选服装套组不存在" },
        },
        { status: 404 }
      );
    case "NOT_FOUND":
      return NextResponse.json(
        { error: "未找到该排期记录", code: "NOT_FOUND" },
        { status: 404 }
      );
    case "OVERLAP_CONFLICT":
      return NextResponse.json(
        {
          error: result.message,
          code: "OVERLAP_CONFLICT",
          conflict: result.conflict,
          issues: { startDate: result.message },
        },
        { status: 409 }
      );
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}
