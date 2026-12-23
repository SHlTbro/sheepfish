import { asc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db";
import {
  appSeedFlags,
  packingSteps,
  ruleSections,
  type PackingPhotoRecord,
  type PackingStepRow,
  type PackingVideoLinkRecord,
  type RuleCategory,
  type RuleSectionRow,
} from "@/db/schema";
import {
  RULE_CATEGORY_LABELS,
  ruleCategorySchema,
  VIDEO_PLATFORM_LABELS,
  videoPlatformSchema,
  type PublicPackingPhoto,
  type PublicPackingStep,
  type PublicPackingVideoLink,
  type PublicRuleSection,
} from "@/domain/rules-shared";
import { uploadImage, type UploadImageResult } from "@/domain/media";
import { extractZodFieldIssues, noNulString } from "@/lib/validation";
import { assertSafeObjectKey, type ObjectStorageAdapter } from "@/storage/adapter";

export {
  RULE_CATEGORY_LABELS,
  ruleCategorySchema,
  VIDEO_PLATFORM_LABELS,
  videoPlatformSchema,
};
export type {
  PublicPackingPhoto,
  PublicPackingStep,
  PublicPackingVideoLink,
  PublicRuleSection,
};

export const RULES_PACKING_SEED_KEY = "rules_packing_v1";

export const packingImageKindSchema = z.enum(["step", "cover"]);
export type PackingImageKind = z.infer<typeof packingImageKindSchema>;

const CONTROL_OR_WHITESPACE_REGEX = /[\u0000-\u001f\u007f\s]/;

export function isSafeHttpUrl(raw: string): boolean {
  if (!raw || CONTROL_OR_WHITESPACE_REGEX.test(raw)) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizePackingObjectKey(
  raw: string,
  allowedPrefix?: "packing/step/" | "packing/cover/"
): string | null {
  if (!raw || CONTROL_OR_WHITESPACE_REGEX.test(raw)) {
    return null;
  }
  try {
    const safe = assertSafeObjectKey(raw);
    const prefixes: ReadonlyArray<"packing/step/" | "packing/cover/"> = allowedPrefix
      ? [allowedPrefix]
      : ["packing/step/", "packing/cover/"];
    for (const prefix of prefixes) {
      if (safe.startsWith(prefix) && safe.length > prefix.length) {
        return safe;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function isSafeImageUrl(
  raw: string,
  allowedPrefix: "packing/step/" | "packing/cover/"
): boolean {
  if (!raw || CONTROL_OR_WHITESPACE_REGEX.test(raw)) {
    return false;
  }
  if (raw.startsWith("/api/media/")) {
    const rawKey = raw.slice("/api/media/".length);
    const normalized = normalizePackingObjectKey(rawKey, allowedPrefix);
    return normalized !== null && normalized === rawKey;
  }
  return isSafeHttpUrl(raw);
}

export const ruleSectionInputSchema = z.object({
  category: ruleCategorySchema,
  title: noNulString()
    .trim()
    .min(1, "请填写规则卡片标题")
    .max(80, "规则标题不能超过 80 字"),
  items: z
    .array(
      noNulString()
        .trim()
        .min(1, "条款要点不能为空")
        .max(300, "单条规则要点不能超过 300 字")
    )
    .min(1, "请至少填写一条规则要点")
    .max(30, "单张卡片最多 30 条规则要点"),
  isPublished: z.boolean().default(true),
  sortOrder: z
    .number()
    .int("排序值必须为整数")
    .min(0, "排序值不能小于 0")
    .max(9999, "排序值不能超过 9999")
    .default(0),
});

export type RuleSectionInput = z.input<typeof ruleSectionInputSchema>;

export const packingPhotoInputSchema = z.object({
  url: noNulString()
    .trim()
    .min(1, "步骤图地址不能为空")
    .max(500, "步骤图地址过长")
    .refine((value) => isSafeImageUrl(value, "packing/step/"), "步骤图地址格式无效"),
  objectKey: noNulString()
    .trim()
    .min(1, "步骤图存储标识不能为空")
    .max(255, "步骤图存储标识过长")
    .refine(
      (value) => normalizePackingObjectKey(value, "packing/step/") !== null,
      "步骤图存储标识无效"
    )
    .transform((value) => normalizePackingObjectKey(value, "packing/step/")!),
});

export const packingVideoLinkInputSchema = z
  .object({
    platform: videoPlatformSchema,
    title: noNulString()
      .trim()
      .min(1, "请填写视频标题")
      .max(80, "视频标题不能超过 80 字"),
    url: noNulString()
      .trim()
      .min(1, "请填写视频链接")
      .max(500, "视频链接不能超过 500 字符")
      .refine(isSafeHttpUrl, "仅支持 http:// 或 https:// 开头的外部视频链接"),
    shareToken: noNulString()
      .trim()
      .max(300, "复制口令不能超过 300 字")
      .default(""),
    coverImageUrl: noNulString()
      .trim()
      .max(500, "封面图地址过长")
      .nullable()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null))
      .refine(
        (value) => value === null || isSafeImageUrl(value, "packing/cover/"),
        "封面图地址格式无效"
      ),
    coverObjectKey: noNulString()
      .trim()
      .max(255, "封面图存储标识过长")
      .nullable()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null))
      .refine(
        (value) => value === null || normalizePackingObjectKey(value, "packing/cover/") !== null,
        "封面图存储标识无效"
      )
      .transform((value) =>
        value === null ? null : normalizePackingObjectKey(value, "packing/cover/")
      ),
  })
  .transform((value) => ({
    ...value,
    coverObjectKey: value.coverImageUrl ? value.coverObjectKey : null,
  }));

export const packingStepInputSchema = z.object({
  title: noNulString()
    .trim()
    .min(1, "请填写打包步骤标题")
    .max(80, "步骤标题不能超过 80 字"),
  description: noNulString()
    .trim()
    .min(1, "请填写打包步骤说明")
    .max(1000, "步骤说明不能超过 1000 字"),
  checklistTip: noNulString()
    .max(200, "自检提示不能超过 200 字")
    .nullable()
    .optional()
    .transform((value) => {
      if (value === null || value === undefined) return null;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : null;
    }),
  photos: z
    .array(packingPhotoInputSchema)
    .max(12, "单个步骤最多上传 12 张步骤图")
    .default([]),
  videoLinks: z
    .array(packingVideoLinkInputSchema)
    .max(10, "单个步骤最多添加 10 条视频外链")
    .default([]),
  isPublished: z.boolean().default(true),
  sortOrder: z
    .number()
    .int("排序值必须为整数")
    .min(0, "排序值不能小于 0")
    .max(9999, "排序值不能超过 9999")
    .default(0),
});

export type PackingStepInput = z.input<typeof packingStepInputSchema>;

export type AdminRuleSection = RuleSectionRow;
export type AdminPackingStep = PackingStepRow;

export function toPublicRuleSection(row: RuleSectionRow): PublicRuleSection {
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    items: row.items,
    sortOrder: row.sortOrder,
  };
}

export function toPublicPackingStep(row: PackingStepRow): PublicPackingStep {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    checklistTip: row.checklistTip,
    photos: row.photos.map((photo) => ({ url: photo.url })),
    videoLinks: row.videoLinks.map((link) => ({
      platform: link.platform,
      title: link.title,
      url: link.url,
      shareToken: link.shareToken,
      coverImageUrl: link.coverImageUrl,
    })),
    sortOrder: row.sortOrder,
  };
}

const DEFAULT_RULE_SECTIONS: ReadonlyArray<{
  category: RuleCategory;
  title: string;
  items: string[];
  sortOrder: number;
}> = [
  {
    category: "hygiene",
    title: "卫生与一客一洗声明",
    sortOrder: 10,
    items: [
      "每套服装寄回完成验收后均执行一客一洗与除味护理，发前会核对领口、袖口与里衬整洁度并留底实拍。",
      "贴身打底、安全裤、丝袜等私密单品默认不含或建议自带，减少交叉接触。",
      "如对香氛洗涤剂或柔顺剂敏感，请在发货前提前私信备注，可安排无香清洗处理。",
    ],
  },
  {
    category: "unboxing",
    title: "强制一镜到底开箱视频规范",
    sortOrder: 20,
    items: [
      "签收包裹后务必从完整清晰的快递面单开始录制「一镜到底、无剪辑、无遮挡」开箱视频。",
      "视频内需逐件清点主衣、假发与全部配饰，并对发现的原有瑕疵或漏件给特写；签收 24 小时内凭完整视频反馈均免责。",
      "未提供完整一镜到底开箱视频时，寄回验收如发现缺件、破损或明显污渍将默认按租用期间责任处理。",
    ],
  },
  {
    category: "deposit",
    title: "定金锁档与改期跑单规则",
    sortOrder: 30,
    items: [
      "所有档期均以实付定金为准锁定，仅口头问档不作预留；付定金前请先确认尺码、穿着日期与本页规则。",
      "距发货日 7 天以上可免费申请改期 1 次（需目标档期空闲）；距发货不足 7 天取消或临时跑单定金不退。",
      "发货前请按约定补齐尾款与押金，逾期未补齐将自动释放档期且定金不予退还。",
    ],
  },
  {
    category: "deposit",
    title: "押金退还时效与验收说明",
    sortOrder: 40,
    items: [
      "请于租期结束后次日 18:00 前寄出并私信发送快递单号，返还运费由租客承担（拒收到付件）。",
      "签收返还包裹后 48 小时内完成逐件清点与状态核验，确认无缺损及额外清洗抵扣后原路全额退还押金。",
      "如验收中发现异常情况会第一时间发实拍图与开箱底图沟通，绝不无故拖延或私自扣款。",
    ],
  },
  {
    category: "cleaning",
    title: "正常穿着与清洗抵扣梯度",
    sortOrder: 50,
    items: [
      "正常穿着产生的轻微浮灰、可常规水洗汗渍免收额外清洗费；请勿自行机洗、漂白或高温烘干。",
      "领口/内衬明显粉底液、口红印、轻微油渍或亮片胶印：按专业局部去渍成本抵扣 20–50 元。",
      "浓重烟味/香水味残留、大片血渍染色、潮湿封箱闷出霉斑或大面积勾丝起球：按精洗修复成本抵扣 50–150 元。",
    ],
  },
  {
    category: "damage",
    title: "配件缺损与损坏赔偿标准",
    sortOrder: 60,
    items: [
      "小件可单配饰品（发夹、丝带、胸针、纽扣、配饰链等）遗失或断裂：按单件补配成本或对应清点表标价扣除。",
      "假发严重打结炸毛无法恢复造型、私自剪刘海或烫焦：按假发重置造型费或假发原价赔偿。",
      "主衣破洞、烫洞、不可逆大面积染色或核心部件遗失导致无法继续出租：按服装原价（或协商残值）买断赔偿。",
    ],
  },
  {
    category: "overdue",
    title: "逾期寄回计费说明",
    sortOrder: 70,
    items: [
      "租期结束后次日 18:00 前未产生真实快递揽收记录即视为逾期，按对应套组日租金逐日计收逾期费。",
      "如因逾期返还导致下一位已锁档租客无法按期收到，需承担加急顺丰差价或对应违约损失。",
      "遇极端天气或快递停运等不可抗力请提前私信说明并附凭证，双方协商顺延。",
    ],
  },
];

const DEFAULT_PACKING_STEPS: ReadonlyArray<{
  title: string;
  description: string;
  checklistTip: string;
  sortOrder: number;
}> = [
  {
    title: "彻底晾干防霉后再收纳",
    description:
      "穿着结束后请先在阴凉通风处自然晾透汗气与水汽，切勿带潮气或刚喷完定型喷雾就直接装入密封袋，防止运输途中闷出霉点、异味或金属件氧化。",
    checklistTip: "确认主衣里衬、领口与配饰已完全干爽无潮气",
    sortOrder: 10,
  },
  {
    title: "假发套回防压网并用纸团填充",
    description:
      "顺毛轻梳假发后套回防压发网并装入自封袋；造型硬发包、兽耳或虎口夹请在周围塞入干净软纸团承托缓冲，避免运输重压变形。",
    checklistTip: "假发已戴防压网装袋，造型部位已用纸团填充防压",
    sortOrder: 20,
  },
  {
    title: "重工硬配饰与金属件气泡膜分装",
    description:
      "头饰、金属链条、胸针别针、亚克力挂件及带钻硬配饰请务必单独用气泡膜或小硬盒包好，避免运输晃动刮伤雪纺/缎面布料或折断尖角。",
    checklistTip: "所有硬质、带别针或尖角配饰均已单独气泡膜分装",
    sortOrder: 30,
  },
  {
    title: "对照配件清点表逐项自检装箱",
    description:
      "按服装配件清单逐件核对主衣、腰封、衬裙、袜饰、小发夹与备用扣数量，重物垫箱底、轻软衣物放上层，使用完整硬质纸箱封装。",
    checklistTip: "已逐项清点主衣与全部小配件，无遗漏在化妆包或房间",
    sortOrder: 40,
  },
  {
    title: "封箱留底并发送清晰快递面单",
    description:
      "封箱前建议拍一张完整装箱俯拍图留底，箱口用防潮胶带十字封牢；快递揽收后请第一时间将清晰快递面单与单号私信发给博主以便跟进验收退押。",
    checklistTip: "已拍装箱留底与清晰快递面单，并将单号发送给博主",
    sortOrder: 50,
  },
];

export async function ensureDefaultRulesAndPacking(db: Database): Promise<boolean> {
  const existingFlag = await db
    .select({ seedKey: appSeedFlags.seedKey })
    .from(appSeedFlags)
    .where(eq(appSeedFlags.seedKey, RULES_PACKING_SEED_KEY))
    .limit(1);

  if (existingFlag[0]) {
    return false;
  }

  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(appSeedFlags)
      .values({ seedKey: RULES_PACKING_SEED_KEY })
      .onConflictDoNothing()
      .returning({ seedKey: appSeedFlags.seedKey });

    if (inserted.length === 0) {
      return false;
    }

    await tx.insert(ruleSections).values(
      DEFAULT_RULE_SECTIONS.map((section) => ({
        category: section.category,
        title: section.title,
        items: section.items,
        isPublished: true,
        sortOrder: section.sortOrder,
      }))
    );

    await tx.insert(packingSteps).values(
      DEFAULT_PACKING_STEPS.map((step) => ({
        title: step.title,
        description: step.description,
        checklistTip: step.checklistTip,
        photos: [],
        videoLinks: [],
        isPublished: true,
        sortOrder: step.sortOrder,
      }))
    );

    return true;
  });
}

export async function listPublicRuleSections(db: Database): Promise<PublicRuleSection[]> {
  await ensureDefaultRulesAndPacking(db);
  const rows = await db
    .select()
    .from(ruleSections)
    .where(eq(ruleSections.isPublished, true))
    .orderBy(asc(ruleSections.sortOrder), asc(ruleSections.id));
  return rows.map(toPublicRuleSection);
}

export async function listAdminRuleSections(db: Database): Promise<AdminRuleSection[]> {
  await ensureDefaultRulesAndPacking(db);
  return db
    .select()
    .from(ruleSections)
    .orderBy(asc(ruleSections.sortOrder), asc(ruleSections.id));
}

export type SaveRuleSectionResult =
  | { ok: true; rule: AdminRuleSection }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> }
  | { ok: false; code: "NOT_FOUND" };

export async function createRuleSection(params: {
  db: Database;
  input: unknown;
}): Promise<
  | { ok: true; rule: AdminRuleSection }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> }
> {
  const parsed = ruleSectionInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  await ensureDefaultRulesAndPacking(params.db);
  const inserted = await params.db
    .insert(ruleSections)
    .values({
      category: parsed.data.category,
      title: parsed.data.title,
      items: parsed.data.items,
      isPublished: parsed.data.isPublished,
      sortOrder: parsed.data.sortOrder,
      updatedAt: new Date(),
    })
    .returning();

  const row = inserted[0];
  if (!row) {
    throw new Error("Failed to create rule section");
  }
  return { ok: true, rule: row };
}

export async function updateRuleSection(params: {
  db: Database;
  id: number;
  input: unknown;
}): Promise<SaveRuleSectionResult> {
  const parsed = ruleSectionInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  const updated = await params.db
    .update(ruleSections)
    .set({
      category: parsed.data.category,
      title: parsed.data.title,
      items: parsed.data.items,
      isPublished: parsed.data.isPublished,
      sortOrder: parsed.data.sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(ruleSections.id, params.id))
    .returning();

  const row = updated[0];
  if (!row) {
    return { ok: false, code: "NOT_FOUND" };
  }
  return { ok: true, rule: row };
}

export type DeleteEntityResult = { ok: true; id: number } | { ok: false; code: "NOT_FOUND" };

export async function deleteRuleSection(params: {
  db: Database;
  id: number;
}): Promise<DeleteEntityResult> {
  const deleted = await params.db
    .delete(ruleSections)
    .where(eq(ruleSections.id, params.id))
    .returning({ id: ruleSections.id });

  if (!deleted[0]) {
    return { ok: false, code: "NOT_FOUND" };
  }
  return { ok: true, id: deleted[0].id };
}

function collectPackingObjectKeys(step: {
  photos: readonly PackingPhotoRecord[];
  videoLinks: readonly PackingVideoLinkRecord[];
}): Set<string> {
  const keys = new Set<string>();
  for (const photo of step.photos) {
    const normalized = normalizePackingObjectKey(photo.objectKey, "packing/step/");
    if (normalized) {
      keys.add(normalized);
    }
  }
  for (const link of step.videoLinks) {
    if (link.coverObjectKey) {
      const normalized = normalizePackingObjectKey(link.coverObjectKey, "packing/cover/");
      if (normalized) {
        keys.add(normalized);
      }
    }
  }
  return keys;
}

async function collectReferencedPackingObjectKeys(params: {
  db: Pick<Database, "select">;
  excludeStepId?: number;
}): Promise<Set<string>> {
  const rows =
    params.excludeStepId !== undefined
      ? await params.db
          .select({
            photos: packingSteps.photos,
            videoLinks: packingSteps.videoLinks,
          })
          .from(packingSteps)
          .where(ne(packingSteps.id, params.excludeStepId))
      : await params.db
          .select({
            photos: packingSteps.photos,
            videoLinks: packingSteps.videoLinks,
          })
          .from(packingSteps);

  const referenced = new Set<string>();
  for (const row of rows) {
    for (const key of collectPackingObjectKeys(row)) {
      referenced.add(key);
    }
  }
  return referenced;
}

async function deleteObjectKeysBestEffort(params: {
  storage: ObjectStorageAdapter;
  keys: Iterable<string>;
}): Promise<void> {
  for (const key of params.keys) {
    await params.storage.deleteObject(key).catch(() => undefined);
  }
}

export async function uploadPackingImage(params: {
  storage: ObjectStorageAdapter;
  buffer: Buffer;
  kind: PackingImageKind;
}): Promise<UploadImageResult> {
  const folder = params.kind === "cover" ? "packing/cover" : "packing/step";
  const maxWidth = params.kind === "cover" ? 1200 : 1600;
  return uploadImage({
    storage: params.storage,
    buffer: params.buffer,
    folder,
    maxWidth,
  });
}

export async function deleteUnreferencedPackingImage(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  objectKey: string;
}): Promise<{ ok: true; deleted: boolean } | { ok: false; code: "INVALID_KEY" }> {
  const normalized = normalizePackingObjectKey(params.objectKey);
  if (!normalized) {
    return { ok: false, code: "INVALID_KEY" };
  }

  const referenced = await collectReferencedPackingObjectKeys({ db: params.db });
  if (referenced.has(normalized)) {
    return { ok: true, deleted: false };
  }

  await params.storage.deleteObject(normalized).catch(() => undefined);
  return { ok: true, deleted: true };
}

export async function listPublicPackingSteps(db: Database): Promise<PublicPackingStep[]> {
  await ensureDefaultRulesAndPacking(db);
  const rows = await db
    .select()
    .from(packingSteps)
    .where(eq(packingSteps.isPublished, true))
    .orderBy(asc(packingSteps.sortOrder), asc(packingSteps.id));
  return rows.map(toPublicPackingStep);
}

export async function listAdminPackingSteps(db: Database): Promise<AdminPackingStep[]> {
  await ensureDefaultRulesAndPacking(db);
  return db
    .select()
    .from(packingSteps)
    .orderBy(asc(packingSteps.sortOrder), asc(packingSteps.id));
}

export type SavePackingStepResult =
  | { ok: true; step: AdminPackingStep }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> }
  | { ok: false; code: "NOT_FOUND" };

export async function createPackingStep(params: {
  db: Database;
  input: unknown;
}): Promise<
  | { ok: true; step: AdminPackingStep }
  | { ok: false; code: "VALIDATION_ERROR"; issues: Record<string, string> }
> {
  const parsed = packingStepInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  await ensureDefaultRulesAndPacking(params.db);
  const inserted = await params.db
    .insert(packingSteps)
    .values({
      title: parsed.data.title,
      description: parsed.data.description,
      checklistTip: parsed.data.checklistTip,
      photos: parsed.data.photos,
      videoLinks: parsed.data.videoLinks,
      isPublished: parsed.data.isPublished,
      sortOrder: parsed.data.sortOrder,
      updatedAt: new Date(),
    })
    .returning();

  const row = inserted[0];
  if (!row) {
    throw new Error("Failed to create packing step");
  }
  return { ok: true, step: row };
}

export async function updatePackingStep(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  id: number;
  input: unknown;
}): Promise<SavePackingStepResult> {
  const parsed = packingStepInputSchema.safeParse(params.input);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      issues: extractZodFieldIssues(parsed.error),
    };
  }

  const txResult = await params.db.transaction(async (tx) => {
    const locked = await tx
      .select()
      .from(packingSteps)
      .where(eq(packingSteps.id, params.id))
      .for("update")
      .limit(1);

    const existing = locked[0];
    if (!existing) {
      return null;
    }

    const updated = await tx
      .update(packingSteps)
      .set({
        title: parsed.data.title,
        description: parsed.data.description,
        checklistTip: parsed.data.checklistTip,
        photos: parsed.data.photos,
        videoLinks: parsed.data.videoLinks,
        isPublished: parsed.data.isPublished,
        sortOrder: parsed.data.sortOrder,
        updatedAt: new Date(),
      })
      .where(eq(packingSteps.id, params.id))
      .returning();

    const row = updated[0];
    if (!row) {
      return null;
    }

    const previousKeys = collectPackingObjectKeys(existing);
    const nextKeys = collectPackingObjectKeys(row);
    const candidateKeys: string[] = [];
    for (const key of previousKeys) {
      if (!nextKeys.has(key)) {
        candidateKeys.push(key);
      }
    }

    if (candidateKeys.length === 0) {
      return { row, removedKeys: [] as string[] };
    }

    const stillReferenced = await collectReferencedPackingObjectKeys({
      db: tx,
      excludeStepId: params.id,
    });
    const removedKeys = candidateKeys.filter((key) => !stillReferenced.has(key));

    return { row, removedKeys };
  });

  if (!txResult) {
    return { ok: false, code: "NOT_FOUND" };
  }

  await deleteObjectKeysBestEffort({
    storage: params.storage,
    keys: txResult.removedKeys,
  });
  return { ok: true, step: txResult.row };
}

export async function deletePackingStep(params: {
  db: Database;
  storage: ObjectStorageAdapter;
  id: number;
}): Promise<DeleteEntityResult> {
  const txResult = await params.db.transaction(async (tx) => {
    const deleted = await tx
      .delete(packingSteps)
      .where(eq(packingSteps.id, params.id))
      .returning();

    const row = deleted[0];
    if (!row) {
      return null;
    }

    const candidateKeys = [...collectPackingObjectKeys(row)];
    if (candidateKeys.length === 0) {
      return { id: row.id, keysToDelete: [] as string[] };
    }

    const stillReferenced = await collectReferencedPackingObjectKeys({ db: tx });
    const keysToDelete = candidateKeys.filter((key) => !stillReferenced.has(key));
    return { id: row.id, keysToDelete };
  });

  if (!txResult) {
    return { ok: false, code: "NOT_FOUND" };
  }

  await deleteObjectKeysBestEffort({
    storage: params.storage,
    keys: txResult.keysToDelete,
  });
  return { ok: true, id: txResult.id };
}
