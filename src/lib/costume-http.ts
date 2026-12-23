import { NextResponse } from "next/server";
import type { CostumeMutationResult, CreateCostumeResult } from "@/domain/costume";

type CostumeMutationFailure =
  | Extract<CostumeMutationResult, { ok: false }>
  | Extract<CreateCostumeResult, { ok: false }>;

export function mapCostumeMutationError(result: CostumeMutationFailure): NextResponse {
  switch (result.code) {
    case "VALIDATION_ERROR": {
      const firstIssue = Object.values(result.issues)[0] ?? "服装信息校验失败";
      return NextResponse.json(
        { error: firstIssue, issues: result.issues },
        { status: 400 }
      );
    }
    case "SLUG_CONFLICT":
      return NextResponse.json(
        {
          error: "该 URL 标识（slug）已被其他服装占用，请更换后再保存",
          code: "SLUG_CONFLICT",
          issues: { slug: "该 URL 标识（slug）已被占用，请更换" },
        },
        { status: 409 }
      );
    case "NOT_FOUND":
      return NextResponse.json({ error: "未找到该服装套组" }, { status: 404 });
    default: {
      const _exhaustive: never = result;
      return _exhaustive;
    }
  }
}
