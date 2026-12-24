import { z } from "zod";
import type { CostumePublishStatus } from "@/db/schema";
import { isCalendarDate } from "@/lib/calendar-date";

export const OCCUPANCY_TYPES = ["rental", "self_use"] as const;
export type OccupancyType = (typeof OCCUPANCY_TYPES)[number];

export const RENTAL_STATUSES = [
  "deposit_paid",
  "security_paid",
  "shipped",
  "returned_inspecting",
  "completed",
  "issue_pending",
] as const;
export type RentalStatus = (typeof RENTAL_STATUSES)[number];

export const occupancyTypeSchema = z.enum(OCCUPANCY_TYPES, {
  required_error: "请选择占用类型",
  invalid_type_error: "占用类型无效",
});
export const rentalStatusSchema = z.enum(RENTAL_STATUSES, {
  required_error: "请选择出租状态",
  invalid_type_error: "出租状态无效",
});

const NO_NUL_STRING = /^[^\0]*$/;

export const scheduleBlockInputSchema = z
  .object(
    {
      costumeId: z
        .number({
          required_error: "请选择有效的服装套组",
          invalid_type_error: "请选择有效的服装套组",
        })
        .int("请选择有效的服装套组")
        .min(1, "请选择有效的服装套组")
        .max(2_147_483_647, "请选择有效的服装套组"),
      startDate: z
        .string({
          required_error: "请填写合法的开始日期（YYYY-MM-DD）",
          invalid_type_error: "请填写合法的开始日期（YYYY-MM-DD）",
        })
        .regex(NO_NUL_STRING, "输入包含非法字符")
        .trim()
        .refine((value) => isCalendarDate(value), "请填写合法的开始日期（YYYY-MM-DD）"),
      endDate: z
        .string({
          required_error: "请填写合法的结束日期（YYYY-MM-DD）",
          invalid_type_error: "请填写合法的结束日期（YYYY-MM-DD）",
        })
        .regex(NO_NUL_STRING, "输入包含非法字符")
        .trim()
        .refine((value) => isCalendarDate(value), "请填写合法的结束日期（YYYY-MM-DD）"),
      occupancyType: occupancyTypeSchema,
      renterLabel: z
        .string({ invalid_type_error: "租客标识或事由格式无效" })
        .regex(NO_NUL_STRING, "输入包含非法字符")
        .trim()
        .max(120, "租客标识或事由不能超过 120 字")
        .default(""),
      rentalStatus: rentalStatusSchema.default("deposit_paid"),
      notes: z
        .string({ invalid_type_error: "备注格式无效" })
        .regex(NO_NUL_STRING, "输入包含非法字符")
        .max(2000, "备注不能超过 2000 字")
        .nullish()
        .transform((value) => {
          if (value === undefined || value === null) return null;
          const normalized = value.replace(/\r\n/g, "\n").trim();
          return normalized.length > 0 ? normalized : null;
        }),
    },
    {
      invalid_type_error: "排期请求体必须是 JSON 对象",
    }
  )
  .superRefine((data, ctx) => {
    if (data.startDate > data.endDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "结束日期不能早于开始日期",
      });
    }
    if (data.occupancyType === "rental" && data.renterLabel.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["renterLabel"],
        message: "租客出租时必须填写租客标识（昵称/QQ/微信）",
      });
    }
  });

export type ScheduleBlockInput = z.input<typeof scheduleBlockInputSchema>;

export const OCCUPANCY_TYPE_LABELS: Record<OccupancyType, string> = {
  rental: "租客出租",
  self_use: "自用/维护",
};

export const RENTAL_STATUS_LABELS: Record<RentalStatus, string> = {
  deposit_paid: "已付定金锁档",
  security_paid: "已付押金待发",
  shipped: "已寄出",
  returned_inspecting: "已寄回待验收",
  completed: "已完结",
  issue_pending: "异常待处理",
};

export const RENTAL_STATUS_BADGE_CLASSES: Record<RentalStatus, string> = {
  deposit_paid: "border-sky-200 bg-sky-50 text-sky-800",
  security_paid: "border-indigo-200 bg-indigo-50 text-indigo-800",
  shipped: "border-violet-200 bg-violet-50 text-violet-800",
  returned_inspecting: "border-amber-200 bg-amber-50 text-amber-800",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  issue_pending: "border-rose-200 bg-rose-50 text-rose-800",
};

export const publicOccupiedSpanSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
});

export type PublicOccupiedSpan = z.infer<typeof publicOccupiedSpanSchema>;

export const publicCostumeScheduleResponseSchema = z.object({
  spans: z.array(publicOccupiedSpanSchema),
});

export type PublicCostumeScheduleResponse = z.infer<
  typeof publicCostumeScheduleResponseSchema
>;

export const adminScheduleBlockSchema = z.object({
  id: z.number().int().positive(),
  costumeId: z.number().int().positive(),
  costumeSlug: z.string(),
  costumeTitle: z.string(),
  characterName: z.string(),
  sizeLabel: z.string(),
  publishStatus: z.enum(["draft", "published", "archived"]),
  startDate: z.string(),
  endDate: z.string(),
  occupancyType: occupancyTypeSchema,
  renterLabel: z.string(),
  rentalStatus: rentalStatusSchema,
  notes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AdminScheduleBlock = z.infer<typeof adminScheduleBlockSchema>;

export const scheduleConflictDetailSchema = z.object({
  id: z.number().int().positive(),
  startDate: z.string(),
  endDate: z.string(),
  occupancyType: occupancyTypeSchema,
  renterLabel: z.string(),
  rentalStatus: rentalStatusSchema,
});

export type ScheduleConflictDetail = z.infer<typeof scheduleConflictDetailSchema>;

export const adminScheduleCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  deposit_paid: z.number().int().nonnegative(),
  security_paid: z.number().int().nonnegative(),
  shipped: z.number().int().nonnegative(),
  returned_inspecting: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  issue_pending: z.number().int().nonnegative(),
});

export type AdminScheduleCounts = z.infer<typeof adminScheduleCountsSchema>;

export const adminScheduleListResponseSchema = z.object({
  items: z.array(adminScheduleBlockSchema),
  counts: adminScheduleCountsSchema,
});

export type AdminScheduleListResult = z.infer<typeof adminScheduleListResponseSchema>;

export interface AdminCostumeOption {
  id: number;
  slug: string;
  title: string;
  characterName: string;
  sizeLabel: string;
  publishStatus: CostumePublishStatus;
}

export function formatScheduleDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) {
    return startDate;
  }
  return `${startDate} 至 ${endDate}`;
}

export function formatScheduleConflictMessage(conflict?: ScheduleConflictDetail): string {
  if (!conflict) {
    return "该日期区间与已有排期重叠，请调整起止日期后再保存";
  }
  const rangeText = formatScheduleDateRange(conflict.startDate, conflict.endDate);
  const typeLabel = OCCUPANCY_TYPE_LABELS[conflict.occupancyType];
  const holderText = conflict.renterLabel.trim()
    ? `${typeLabel}：${conflict.renterLabel.trim()}`
    : typeLabel;
  return `排期冲突：与已有档期 ${rangeText}（${holderText}）日期重叠，请调整起止日期`;
}

export const adminScheduleMutationResponseSchema = z.object({
  block: adminScheduleBlockSchema.optional(),
  error: z.string().optional(),
  code: z.string().optional(),
  issues: z.record(z.string()).optional(),
  conflict: scheduleConflictDetailSchema.optional(),
});
