import { z } from "zod";

export const RULE_CATEGORIES = [
  "hygiene",
  "unboxing",
  "deposit",
  "cleaning",
  "damage",
  "overdue",
  "other",
] as const;

export type RuleCategory = (typeof RULE_CATEGORIES)[number];

export const VIDEO_PLATFORMS = ["douyin", "xiaohongshu"] as const;

export type VideoPlatform = (typeof VIDEO_PLATFORMS)[number];

export interface PackingPhotoRecord {
  url: string;
  objectKey: string;
}

export interface PackingVideoLinkRecord {
  platform: VideoPlatform;
  title: string;
  url: string;
  shareToken: string;
  coverImageUrl: string | null;
  coverObjectKey: string | null;
}

export const ruleCategorySchema = z.enum(RULE_CATEGORIES);
export const videoPlatformSchema = z.enum(VIDEO_PLATFORMS);

export const RULE_CATEGORY_LABELS: Record<RuleCategory, string> = {
  hygiene: "卫生与一客一洗",
  unboxing: "开箱视频防扯皮",
  deposit: "定金与押金规则",
  cleaning: "清洗抵扣梯度",
  damage: "缺损与赔偿标准",
  overdue: "逾期计费说明",
  other: "其他补充说明",
};

export const VIDEO_PLATFORM_LABELS: Record<VideoPlatform, string> = {
  douyin: "抖音",
  xiaohongshu: "小红书",
};

export interface PublicRuleSection {
  id: number;
  category: RuleCategory;
  title: string;
  items: string[];
  sortOrder: number;
}

export type PublicPackingPhoto = Pick<PackingPhotoRecord, "url">;

export type PublicPackingVideoLink = Omit<PackingVideoLinkRecord, "coverObjectKey">;

export interface PublicPackingStep {
  id: number;
  title: string;
  description: string;
  checklistTip: string | null;
  photos: PublicPackingPhoto[];
  videoLinks: PublicPackingVideoLink[];
  sortOrder: number;
}
