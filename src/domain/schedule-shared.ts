import { z } from "zod";
import type { CostumePublishStatus } from "@/lib/costume-shared";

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

export const occupancyTypeSchema = z.enum(OCCUPANCY_TYPES);
export const rentalStatusSchema = z.enum(RENTAL_STATUSES);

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

export interface PublicOccupiedSpan {
  startDate: string;
  endDate: string;
}

export interface PublicCostumeScheduleResponse {
  spans: PublicOccupiedSpan[];
}

export interface AdminScheduleBlock {
  id: number;
  costumeId: number;
  costumeSlug: string;
  costumeTitle: string;
  characterName: string;
  sizeLabel: string;
  publishStatus: CostumePublishStatus;
  startDate: string;
  endDate: string;
  occupancyType: OccupancyType;
  renterLabel: string;
  rentalStatus: RentalStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleConflictDetail {
  id: number;
  startDate: string;
  endDate: string;
  occupancyType: OccupancyType;
  renterLabel: string;
  rentalStatus: RentalStatus;
}

export interface AdminScheduleCounts {
  all: number;
  deposit_paid: number;
  security_paid: number;
  shipped: number;
  returned_inspecting: number;
  completed: number;
  issue_pending: number;
}

export interface AdminScheduleListResult {
  items: AdminScheduleBlock[];
  counts: AdminScheduleCounts;
}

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

export const publicOccupiedSpanSchema = z.object({
  startDate: z.string(),
  endDate: z.string(),
});

export const publicCostumeScheduleResponseSchema = z.object({
  spans: z.array(publicOccupiedSpanSchema),
});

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

export const scheduleConflictDetailSchema = z.object({
  id: z.number().int().positive(),
  startDate: z.string(),
  endDate: z.string(),
  occupancyType: occupancyTypeSchema,
  renterLabel: z.string(),
  rentalStatus: rentalStatusSchema,
});

export const adminScheduleListResponseSchema = z.object({
  items: z.array(adminScheduleBlockSchema),
  counts: z.object({
    all: z.number().int().nonnegative(),
    deposit_paid: z.number().int().nonnegative(),
    security_paid: z.number().int().nonnegative(),
    shipped: z.number().int().nonnegative(),
    returned_inspecting: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    issue_pending: z.number().int().nonnegative(),
  }),
});

export const adminScheduleMutationResponseSchema = z.object({
  block: adminScheduleBlockSchema.optional(),
  error: z.string().optional(),
  code: z.string().optional(),
  issues: z.record(z.string()).optional(),
  conflict: scheduleConflictDetailSchema.optional(),
});
