import { z } from "zod"
import type { FieldErrors } from "@/lib/types"

export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง"
}

export function zodToFieldErrors(error: z.ZodError): FieldErrors {
  const result: FieldErrors = {}
  for (const issue of error.issues) {
    const key = issue.path.join(".")
    if (key && !result[key]) result[key] = issue.message
  }
  return result
}

/// เพดานของจำนวนนับ — กันค่าที่ทำให้ยอดสต็อกเพี้ยนถาวร (ledger เป็น append-only ลบคืนไม่ได้)
/// และกัน integer out of range ของคอลัมน์ Int (int4) ใน PostgreSQL
const MAX_COUNT = 1_000_000

const positiveInt = (label: string) =>
  z.coerce
    .number({ error: `${label} ต้องเป็นตัวเลข` })
    .int(`${label} ต้องเป็นจำนวนเต็ม`)
    .positive(`${label} ต้องมากกว่า 0`)
    .max(MAX_COUNT, `${label} ต้องไม่เกิน ${MAX_COUNT.toLocaleString("th-TH")}`)

const nonNegativeInt = (label: string) =>
  z.coerce
    .number({ error: `${label} ต้องเป็นตัวเลข` })
    .int(`${label} ต้องเป็นจำนวนเต็ม`)
    .min(0, `${label} ต้องไม่ติดลบ`)
    .max(MAX_COUNT, `${label} ต้องไม่เกิน ${MAX_COUNT.toLocaleString("th-TH")}`)

export const productSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อสินค้า").max(120, "ชื่อสินค้ายาวเกินไป"),
  sku: z
    .string()
    .trim()
    .max(40, "SKU ยาวเกินไป")
    .optional()
    .transform((v) => (v === "" ? undefined : v)),
  categoryId: z.string({ error: "กรุณาเลือกหมวดหมู่สินค้า" }).trim().min(1, "กรุณาเลือกหมวดหมู่สินค้า"),
  unit: z.string().trim().min(1, "กรุณาระบุหน่วยนับ").max(20, "หน่วยนับยาวเกินไป"),
  price: z.coerce
    .number({ error: "ราคาต้องเป็นตัวเลข" })
    .min(0, "ราคาต้องไม่ติดลบ")
    .max(9_999_999, "ราคาสูงเกินไป"),
  reorderPoint: nonNegativeInt("จุดสั่งซื้อ"),
})

/// รับ null ได้ด้วย เพราะ formData.get() คืน null เมื่อไม่มีฟิลด์นั้น —
/// ถ้าไม่ดักไว้ zod จะคืนข้อความอังกฤษดิบ "expected string, received null" ให้ผู้ใช้ (ละเมิดกติกาข้อ 6)
export const stockMoveSchema = z.object({
  productId: z.string({ error: "กรุณาเลือกสินค้า" }).trim().min(1, "กรุณาเลือกสินค้า"),
  quantity: positiveInt("จำนวน"),
  note: z
    .string({ error: "หมายเหตุไม่ถูกต้อง" })
    .trim()
    .max(200, "หมายเหตุยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

export const idSchema = z.object({
  id: z.string().trim().min(1, "ไม่พบรายการที่ต้องการ"),
})

export const profileSchema = z.object({
  name: z.string().trim().min(1, "กรุณากรอกชื่อ").max(80, "ชื่อยาวเกินไป"),
})

export type ProductInput = z.infer<typeof productSchema>
export type StockMoveInput = z.infer<typeof stockMoveSchema>

// ───────────────────────────── POS (Phase 2.5) ─────────────────────────────

/// เพดานจำนวนเงินต่อบิล — กัน Decimal(12,2) ล้นและกันค่าที่พิมพ์พลาดจนยอดขายเพี้ยนถาวร
const MAX_MONEY = 9_999_999

const money = (label: string) =>
  z.coerce
    .number({ error: `${label} ต้องเป็นตัวเลข` })
    .min(0, `${label} ต้องไม่ติดลบ`)
    .max(MAX_MONEY, `${label} สูงเกินไป`)

/// เงินที่ไม่บังคับกรอก (20g) — "" / null / ไม่ส่ง = null · ถ้ากรอกต้องเป็นตัวเลข ≥ 0 เหมือน money()
const optionalMoney = (label: string) =>
  z.preprocess((value) => (value === "" || value === null || value === undefined ? null : value), money(label).nullable())

export const categorySchema = z.object({
  name: z.string({ error: "กรุณากรอกชื่อหมวดหมู่" }).trim().min(1, "กรุณากรอกชื่อหมวดหมู่").max(60, "ชื่อหมวดหมู่ยาวเกินไป"),
})

export const cartItemSchema = z.object({
  productId: z.string({ error: "กรุณาเลือกสินค้า" }).trim().min(1, "กรุณาเลือกสินค้า"),
  quantity: positiveInt("จำนวน"),
})

/// ตะกร้าถูกส่งมาเป็น JSON string ในฟิลด์ `items` ของ FormData
export const saleSchema = z.object({
  items: z
    .array(cartItemSchema, { error: "ตะกร้าไม่ถูกต้อง" })
    .min(1, "กรุณาเพิ่มสินค้าลงตะกร้าก่อนชำระเงิน")
    .max(200, "รายการในตะกร้ามากเกินไป"),
  discount: money("ส่วนลด"),
  paymentMethod: z.enum(["CASH", "TRANSFER", "QR"], { error: "กรุณาเลือกวิธีชำระเงิน" }),
  amountReceived: money("จำนวนเงินที่รับ"),
  note: z
    .string({ error: "หมายเหตุไม่ถูกต้อง" })
    .trim()
    .max(200, "หมายเหตุยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

export const voidSaleSchema = z.object({
  id: z.string({ error: "ไม่พบบิลที่ต้องการยกเลิก" }).trim().min(1, "ไม่พบบิลที่ต้องการยกเลิก"),
  reason: z
    .string({ error: "เหตุผลไม่ถูกต้อง" })
    .trim()
    .min(1, "กรุณาระบุเหตุผลที่ยกเลิกบิล")
    .max(200, "เหตุผลยาวเกินไป"),
})

export const closingSchema = z.object({
  /// วันทางธุรกิจที่ปิดรอบ (Phase 19) — เลือกย้อนหลังได้ ห้ามอนาคต (ตรวจใน action ด้วย parseBusinessDayKey)
  closingDate: z
    .string({ error: "กรุณาเลือกวันที่ปิดรอบ" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่ปิดรอบไม่ถูกต้อง"),
  countedCash: money("เงินสดที่นับได้"),
  // ยอดจริงของช่องทางอื่น (20g) — ไม่บังคับ · ช่องว่าง/ไม่ส่ง = ไม่ได้กรอก (null) ไม่ใช่ 0
  countedTransfer: optionalMoney("ยอดโอนที่ตรวจได้"),
  countedQR: optionalMoney("ยอด QR หน้าร้านที่ตรวจได้"),
  countedPromptPay: optionalMoney("ยอดพร้อมเพย์ที่ตรวจได้"),
  countedCard: optionalMoney("ยอดบัตรที่ตรวจได้"),
  note: z
    .string({ error: "หมายเหตุไม่ถูกต้อง" })
    .trim()
    .max(200, "หมายเหตุยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

/// แปลง JSON string ของตะกร้าเป็น array ก่อนส่งเข้า zod — พังเมื่อไหร่คืน [] ให้ zod ฟ้องเป็นภาษาไทยแทน
export function parseCartJson(raw: FormDataEntryValue | null): unknown {
  if (typeof raw !== "string" || raw.trim() === "") return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export type CategoryInput = z.infer<typeof categorySchema>
export type SaleInput = z.infer<typeof saleSchema>
export type ClosingInput = z.infer<typeof closingSchema>

/// เปิดรอบที่ปิดแล้วใหม่ (2026-09-30) — บังคับเหตุผลเสมอ เพราะเป็นการย้อนสิ่งที่นับเงินยืนยันไปแล้ว
export const reopenClosingSchema = z.object({
  id: z.string({ error: "ไม่พบรอบที่ต้องการเปิดใหม่" }).trim().min(1, "ไม่พบรอบที่ต้องการเปิดใหม่"),
  reason: z
    .string({ error: "กรุณาระบุเหตุผลที่เปิดรอบใหม่" })
    .trim()
    .min(5, "เหตุผลต้องมีอย่างน้อย 5 ตัวอักษร")
    .max(200, "เหตุผลยาวเกินไป (ไม่เกิน 200 ตัวอักษร)"),
})

// ───────────────────── MJD Mobile Order (Phase 6) ─────────────────────

const requiredId = (label: string) =>
  z.string({ error: label }).trim().min(1, label)

/// เปิดโต๊ะได้ 2 ทาง: ลูกค้าสแกน QR (qrToken) หรือพนักงานกดเปิดเอง (tableId) — ต้องมีอย่างน้อยหนึ่งอย่าง
export const openTableSchema = z
  .object({
    tableId: z.string().trim().optional().transform((v) => (v === "" ? undefined : v)),
    qrToken: z.string().trim().optional().transform((v) => (v === "" ? undefined : v)),
  })
  .refine((v) => Boolean(v.tableId ?? v.qrToken), { message: "ไม่พบโต๊ะที่ต้องการเปิด" })

export const mergeTablesSchema = z
  .object({
    primaryTableId: requiredId("กรุณาเลือกโต๊ะหลัก"),
    secondaryTableId: requiredId("กรุณาเลือกโต๊ะที่จะรวม"),
  })
  .refine((v) => v.primaryTableId !== v.secondaryTableId, {
    message: "รวมโต๊ะกับตัวเองไม่ได้",
    path: ["secondaryTableId"],
  })

export const unmergeTableSchema = z.object({
  secondaryTableId: requiredId("กรุณาเลือกโต๊ะที่จะยกเลิกการรวม"),
})

export const cancelSessionSchema = z.object({
  sessionId: requiredId("ไม่พบโต๊ะที่ต้องการยกเลิก"),
  reason: z
    .string({ error: "เหตุผลไม่ถูกต้อง" })
    .trim()
    .min(1, "กรุณาระบุเหตุผลที่ยกเลิกโต๊ะ")
    .max(200, "เหตุผลยาวเกินไป"),
})

/// ลดจำนวนรายการอาหารหลังส่งครัวแล้ว (F13) — ทำได้เฉพาะรายการที่ครัวยังไม่รับ
export const reduceOrderItemSchema = z.object({
  id: requiredId("ไม่พบรายการอาหารที่ต้องการลดจำนวน"),
  quantity: positiveInt("จำนวนใหม่"),
})

export const cancelOrderItemSchema = z.object({
  id: requiredId("ไม่พบรายการอาหารที่ต้องการยกเลิก"),
  reason: z
    .string({ error: "เหตุผลไม่ถูกต้อง" })
    .trim()
    .min(1, "กรุณาระบุเหตุผลที่ยกเลิกรายการ")
    .max(200, "เหตุผลยาวเกินไป"),
})

// ───────────────────── ฝั่งลูกค้า (Phase 9) ─────────────────────

export const cartLineSchema = z.object({
  menuItemId: requiredId("กรุณาเลือกเมนู"),
  quantity: positiveInt("จำนวน"),
  optionIds: z.array(z.string().trim().min(1)).max(20, "เลือกตัวเลือกมากเกินไป").default([]),
  note: z
    .string({ error: "โน้ตไม่ถูกต้อง" })
    .trim()
    .max(200, "โน้ตยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
  /// พนักงานนวดของบรรทัดบริการ (Phase 20) — ฝั่งพนักงานส่งมาได้ · ฝั่งลูกค้าไม่ส่ง (พนักงานมอบหมายทีหลัง) · เช็คว่าเป็นของร้านใน buildOrderLines
  therapistId: z
    .string()
    .trim()
    .max(64)
    .nullish()
    .transform((v) => (v ? v : undefined)),
})

export const submitOrderSchema = z.object({
  qrToken: requiredId("ไม่พบ QR Code ของโต๊ะนี้"),
  items: z
    .array(cartLineSchema, { error: "ตะกร้าไม่ถูกต้อง" })
    .min(1, "กรุณาเลือกเมนูก่อนยืนยันออร์เดอร์")
    .max(100, "รายการในตะกร้ามากเกินไป"),
})

/// สินค้าในสต็อกบนจอขายอาหาร (Phase 21b · F31) — แยกจาก cartLineSchema โดยตั้งใจ ตะกร้าฝั่งลูกค้าจึงส่งสินค้าไม่ได้เลย
/// ราคา/หมวดที่เปิดขาย/ยอดคงเหลือ ตรวจใหม่ที่ server ทุกครั้ง (`buildProductLines` + `takeStock`)
export const productCartLineSchema = z.object({
  productId: requiredId("กรุณาเลือกสินค้า"),
  quantity: positiveInt("จำนวน"),
})

const productCart = z
  .array(productCartLineSchema, { error: "รายการสินค้าไม่ถูกต้อง" })
  .max(100, "รายการสินค้าในตะกร้ามากเกินไป")
  .default([])

/// ตะกร้าจอขายพนักงานต้องมีอย่างน้อย 1 รายการ รวมเมนูกับสินค้า (ขายสินค้าอย่างเดียวได้)
function requireSomething(
  value: { items: unknown[]; products: unknown[] },
  ctx: z.RefinementCtx,
  message: string,
) {
  if (value.items.length + value.products.length === 0) ctx.addIssue({ code: "custom", path: ["items"], message })
}

/// พนักงานกดสั่งแทนลูกค้าจากจอขาย (Phase 17b) — ตะกร้าชุดเดียวกับฝั่งลูกค้า ต่างกันแค่ตัวระบุโต๊ะ
export const staffTableOrderSchema = z.object({
  tableId: requiredId("กรุณาเลือกโต๊ะ"),
  /// ห้องสปาที่มีบิลเปิดอยู่ (2026-09-23): ส่งเข้าบิลไหน — `sessionId` = บิลเดิมที่เลือก · `newCustomer` = เปิดบิลใหม่แยก
  sessionId: z.string().trim().max(64).optional().transform((value) => value || undefined),
  newCustomer: z.coerce.boolean().default(false),
  billLabel: z.string().trim().max(60, "ชื่อลูกค้ายาวเกินไป (ไม่เกิน 60 ตัวอักษร)").optional().transform((value) => value || undefined),
  items: z.array(cartLineSchema, { error: "ตะกร้าไม่ถูกต้อง" }).max(100, "รายการในตะกร้ามากเกินไป"),
  products: productCart,
}).superRefine((value, ctx) => requireSomething(value, ctx, "กรุณาเลือกเมนูก่อนส่งออร์เดอร์"))

/// ขายอาหารกลับบ้าน (Phase 17c) — ไม่มีโต๊ะ รับเงินตอนสั่ง จึงต้องมีวิธีจ่ายและเงินที่รับเหมือนหน้า POS
export const takeawaySaleSchema = z.object({
  items: z.array(cartLineSchema, { error: "ตะกร้าไม่ถูกต้อง" }).max(100, "รายการในตะกร้ามากเกินไป"),
  products: productCart,
  paymentMethod: z.enum(["CASH", "TRANSFER", "QR"], { error: "กรุณาเลือกวิธีชำระเงิน" }),
  amountReceived: z.coerce.number({ error: "จำนวนเงินที่รับต้องเป็นตัวเลข" }).min(0, "จำนวนเงินที่รับต้องไม่ติดลบ"),
  customerLabel: z
    .string({ error: "ชื่อลูกค้าไม่ถูกต้อง" })
    .trim()
    .max(40, "ชื่อลูกค้ายาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
  // ส่วนลดท้ายบิล (2026-10-03) — ยอดจริงคิดที่ server ด้วย resolveDiscount() ใน lib/discount.ts
  discountMode: z.enum(["AMOUNT", "PERCENT"], { error: "ชนิดส่วนลดไม่ถูกต้อง" }).default("AMOUNT"),
  discountValue: money("ส่วนลด").default(0),
  discountNote: z
    .string({ error: "หมายเหตุส่วนลดไม่ถูกต้อง" })
    .trim()
    .max(60, "หมายเหตุส่วนลดยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
}).superRefine((value, ctx) => requireSomething(value, ctx, "กรุณาเลือกเมนูก่อนรับเงิน"))

export const callStaffSchema = z.object({
  qrToken: requiredId("ไม่พบ QR Code ของโต๊ะนี้"),
  reason: z
    .string({ error: "ข้อความไม่ถูกต้อง" })
    .trim()
    .max(200, "ข้อความยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

export const qrTokenSchema = z.object({
  qrToken: requiredId("ไม่พบ QR Code ของโต๊ะนี้"),
})

export const generateQrSchema = z.object({
  tableId: requiredId("กรุณาเลือกโต๊ะ"),
  type: z.enum(["STATIC", "DYNAMIC"], { error: "ประเภท QR ไม่ถูกต้อง" }),
})

export type CartLineInput = z.infer<typeof cartLineSchema>

// ───────────────────── ชำระเงิน (Phase 10) ─────────────────────

/// ลูกค้าแนบสลิป (Phase 15b) — payload คือข้อความที่อ่านได้จาก mini-QR บนสลิป (เบราว์เซอร์ถอดให้ ไม่ส่งรูป)
export const submitSlipSchema = z.object({
  qrToken: requiredId("ไม่พบ QR Code ของโต๊ะนี้"),
  payload: z.string({ error: "ไม่พบข้อมูลจากสลิป" }).trim().min(20, "อ่าน QR บนสลิปไม่ได้ กรุณาลองใหม่").max(1000, "ข้อมูลสลิปยาวผิดปกติ"),
})

/// พร้อมเพย์ของแพลตฟอร์ม (2026-10-05 · /admin/settings) — เลขว่าง = กลับไปใช้ env · ตรวจรูปแบบจริงที่ action ด้วยตัวสร้าง QR
export const platformPromptPaySchema = z.object({
  promptPayId: z.string({ error: "เลขพร้อมเพย์ไม่ถูกต้อง" }).trim().max(32, "เลขพร้อมเพย์ยาวเกินไป"),
  promptPayName: z.string({ error: "ชื่อบัญชีไม่ถูกต้อง" }).trim().max(80, "ชื่อบัญชียาวเกินไป"),
})

/// ตั้ง/ล้างส่วนลดของบิลโต๊ะ (2026-10-05) — ค่า 0 = ล้างส่วนลด · ยอดบาทจริงคิดที่ computeBillTotals() ตอนปิดบิล
export const sessionDiscountSchema = z.object({
  sessionId: requiredId("ไม่พบบิลที่ต้องการให้ส่วนลด"),
  discountMode: z.enum(["AMOUNT", "PERCENT"], { error: "ชนิดส่วนลดไม่ถูกต้อง" }).default("AMOUNT"),
  discountValue: money("ส่วนลด").default(0),
  discountNote: z
    .string({ error: "หมายเหตุส่วนลดไม่ถูกต้อง" })
    .trim()
    .max(60, "หมายเหตุส่วนลดยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

export const confirmPaymentSchema = z.object({
  sessionId: requiredId("ไม่พบโต๊ะที่ต้องการปิดบิล"),
  paymentMethod: z.enum(["PROMPTPAY", "CARD", "CASH", "TRANSFER"], {
    error: "กรุณาเลือกวิธีชำระเงิน",
  }),
  amountReceived: z.coerce
    .number({ error: "จำนวนเงินที่รับต้องเป็นตัวเลข" })
    .min(0, "จำนวนเงินที่รับต้องไม่ติดลบ")
    .max(9_999_999, "จำนวนเงินสูงเกินไป")
    .optional(),
  reference: z
    .string({ error: "เลขอ้างอิงไม่ถูกต้อง" })
    .trim()
    .max(120, "เลขอ้างอิงยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

/// payload ที่ webhook ของผู้ให้บริการต้องส่งมา — ตั้งใจให้เล็กและเป็นกลาง ไม่ผูกกับเจ้าใดเจ้าหนึ่ง
export const paymentWebhookSchema = z.object({
  reference: z.string({ error: "ต้องมี reference" }).trim().min(1, "ต้องมี reference").max(120),
  sessionId: z.string().trim().min(1).optional(),
  qrToken: z.string().trim().min(1).optional(),
  amount: z.coerce.number({ error: "amount ต้องเป็นตัวเลข" }).min(0).max(9_999_999).optional(),
})

export const startPaymentSchema = z.object({
  qrToken: requiredId("ไม่พบ QR Code ของโต๊ะนี้"),
  method: z.enum(["PROMPTPAY", "CARD"], { error: "กรุณาเลือกวิธีชำระเงิน" }),
})

// ───────────────────── ตั้งค่าร้าน + สมาชิก (Phase 12) ─────────────────────

/// สีธีมต้องเป็น hex 6 หลักเท่านั้น — ค่านี้ถูกยัดลง inline style บน <body> ของฝั่งลูกค้า
/// รับค่าอิสระไม่ได้ เพราะเท่ากับให้ผู้ใช้เขียน CSS ลงหน้าเว็บได้ตามใจ
const hexColor = z
  .string({ error: "กรุณาเลือกสีธีม" })
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "สีธีมต้องเป็นรหัส hex 6 หลัก เช่น #E8571F")

/// URL รูปภาพ — อนุญาตเฉพาะ http/https และ path ภายในเว็บ (กัน javascript: กับ data:)
const imageUrl = z
  .string()
  .trim()
  .max(500, "ลิงก์รูปยาวเกินไป")
  .refine((v) => v === "" || /^(https?:\/\/|\/)/.test(v), "ลิงก์รูปต้องขึ้นต้นด้วย http://, https:// หรือ /")
  .transform((v) => (v === "" ? null : v))

export const storeSettingsSchema = z.object({
  storeName: z.string().trim().min(1, "กรุณากรอกชื่อร้าน").max(80, "ชื่อร้านยาวเกินไป"),
  themeColor: hexColor,
  logoUrl: imageUrl,
  coverImageUrl: imageUrl,
  serviceChargePercent: z.coerce
    .number({ error: "ค่าบริการต้องเป็นตัวเลข" })
    .min(0, "ค่าบริการต้องไม่ติดลบ")
    .max(100, "ค่าบริการต้องไม่เกิน 100%"),
  hasKDS: z.coerce.boolean(),
  /// จอครัว (Phase 19) — เสียงเตือนออร์เดอร์ใหม่ · เปิดกล่องพิมพ์ทิกเก็ต PDF อัตโนมัติ
  kitchenAlertSound: z.coerce.boolean(),
  kitchenAutoPrint: z.coerce.boolean(),
  /// ตัวเลือกร้านนวด (Phase 20)
  spaEnabled: z.coerce.boolean(),
  /// พักระหว่างคิวนวด (นาที · 2026-09-23) — ไม่ส่งมา = ไม่แตะค่าเดิม (ช่องนี้โผล่เฉพาะร้านที่เปิดตัวเลือกร้านนวด)
  bookingBufferMinutes: z.coerce
    .number({ error: "เวลาพักระหว่างคิวต้องเป็นตัวเลข" })
    .int("เวลาพักระหว่างคิวต้องเป็นจำนวนเต็ม (นาที)")
    .min(0, "เวลาพักระหว่างคิวต้องไม่ติดลบ")
    .max(120, "เวลาพักระหว่างคิวต้องไม่เกิน 120 นาที")
    .optional(),
  /// โหมดเริ่มต้นของจอขายอาหาร (2026-09-17)
  posDefaultMode: z.enum(["TABLE", "TAKEAWAY"], { error: "โหมดเริ่มต้นของจอขายไม่ถูกต้อง" }).default("TABLE"),
  crmEnabled: z.coerce.boolean(),
})

/// เมนูแนะนำสูงสุด 6 รายการ — รายการที่ 7 ต้องถูกปฏิเสธที่ server ไม่ใช่แค่ปิดปุ่มบน UI (F21)
export const MAX_FEATURED_MENU = 6

export const featuredMenuSchema = z.object({
  menuItemIds: z
    .array(z.string().trim().min(1))
    .max(MAX_FEATURED_MENU, `ปักหมุดเมนูแนะนำได้สูงสุด ${MAX_FEATURED_MENU} รายการ`)
    .refine((ids) => new Set(ids).size === ids.length, "มีเมนูซ้ำในรายการที่เลือก"),
})

/// เบอร์โทรไทย 10 หลักขึ้นต้นด้วย 0 — เก็บเป็นตัวเลขล้วนเสมอ เบอร์เดียวกันที่พิมพ์คนละรูปแบบ
/// (มีขีด/เว้นวรรค) ต้อง normalize ให้ตรงกัน ไม่งั้น unique ของ Member กันซ้ำไม่ได้จริง
export const registerMemberSchema = z.object({
  qrToken: requiredId("ไม่พบ QR Code ของโต๊ะนี้"),
  phone: z
    .string({ error: "กรุณากรอกเบอร์โทร" })
    .trim()
    .transform((v) => v.replace(/[^0-9]/g, ""))
    .refine((v) => /^0\d{9}$/.test(v), "เบอร์โทรต้องเป็นตัวเลข 10 หลักขึ้นต้นด้วย 0"),
})

// ───────────────────── บทบาทและสิทธิ์ (§4) ─────────────────────

export const roleSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "กรุณากรอกชื่อบทบาท").max(60, "ชื่อบทบาทยาวเกินไป"),
  description: z
    .string()
    .trim()
    .max(200, "คำอธิบายยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

export const assignRoleSchema = z.object({
  userId: requiredId("ไม่พบผู้ใช้ที่ต้องการแก้ไข"),
  /// ว่าง = ถอดบทบาทออก (ผู้ใช้จะเข้าได้เฉพาะ /settings ตาม §4)
  roleId: z
    .string()
    .trim()
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
})

// ───────────────── จัดการโต๊ะและเมนู (master data ของ MJD Mobile Order) ─────────────────

/// รหัสโต๊ะ — ตัวอักษร/ตัวเลข/ขีด เท่านั้น เพราะถูกใช้เป็นข้อความบนทิกเก็ตครัวและใบเสร็จ
const tableCode = z
  .string({ error: "กรุณากรอกรหัสโต๊ะ" })
  .trim()
  .min(1, "กรุณากรอกรหัสโต๊ะ")
  .max(12, "รหัสโต๊ะยาวเกินไป (ไม่เกิน 12 ตัวอักษร)")
  .regex(/^[A-Za-z0-9ก-๙\-]+$/, "รหัสโต๊ะใช้ได้เฉพาะตัวอักษร ตัวเลข และขีด (-)")

/// ชนิดโต๊ะ/ห้อง (Phase 20) — ROOM = ห้องนวด · stationId = ประเภทห้อง (เช็คว่าเป็นของร้านใน action)
const tableKind = z.enum(["TABLE", "ROOM"], { error: "ชนิดไม่ถูกต้อง" }).default("TABLE")
const optionalStationId = z
  .string()
  .trim()
  .max(64, "ประเภทไม่ถูกต้อง")
  .nullish()
  .transform((v) => (v === "" || v === null ? undefined : v))

export const createTableSchema = z.object({ code: tableCode, kind: tableKind, stationId: optionalStationId })

export const renameTableSchema = z.object({
  id: requiredId("ไม่พบโต๊ะที่ต้องการแก้ไข"),
  code: tableCode,
  kind: tableKind,
  stationId: optionalStationId,
})

/// สร้างโต๊ะเป็นชุด เช่น prefix "T" ตั้งแต่ 1 ถึง 16 → T01…T16
/// เพดาน 100 ตัวต่อครั้ง — กันพลาดพิมพ์ 1 ถึง 10000 แล้วถล่มฐาน
export const bulkTableSchema = z
  .object({
    prefix: z
      .string()
      .trim()
      .max(6, "คำนำหน้ายาวเกินไป")
      .regex(/^[A-Za-z0-9ก-๙\-]*$/, "คำนำหน้าใช้ได้เฉพาะตัวอักษร ตัวเลข และขีด (-)"),
    from: z.coerce.number({ error: "เลขเริ่มต้นต้องเป็นตัวเลข" }).int().min(1, "เลขเริ่มต้นต้องมากกว่า 0").max(9999),
    to: z.coerce.number({ error: "เลขสิ้นสุดต้องเป็นตัวเลข" }).int().min(1, "เลขสิ้นสุดต้องมากกว่า 0").max(9999),
  })
  .refine((v) => v.to >= v.from, { message: "เลขสิ้นสุดต้องไม่น้อยกว่าเลขเริ่มต้น", path: ["to"] })
  .refine((v) => v.to - v.from + 1 <= 100, { message: "สร้างได้สูงสุด 100 โต๊ะต่อครั้ง", path: ["to"] })

export const menuItemSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1, "กรุณากรอกชื่อเมนู").max(120, "ชื่อเมนูยาวเกินไป"),
  description: z
    .string()
    .trim()
    .max(300, "คำอธิบายยาวเกินไป")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
  price: z.coerce
    .number({ error: "ราคาต้องเป็นตัวเลข" })
    .min(0, "ราคาต้องไม่ติดลบ")
    .max(999_999, "ราคาสูงเกินไป"),
  imageUrl: z
    .string()
    .trim()
    .max(500, "ลิงก์รูปยาวเกินไป")
    .refine((v) => v === "" || /^(https?:\/\/|\/)/.test(v), "ลิงก์รูปต้องขึ้นต้นด้วย http://, https:// หรือ /")
    .transform((v) => (v === "" ? null : v)),
  isActive: z.coerce.boolean(),
  /// Phase 20 — FOOD/SERVICE · SERVICE ต้องมี durationMinutes (บังคับใน superRefine ด้านล่าง)
  itemType: z.enum(["FOOD", "SERVICE"], { error: "ชนิดรายการไม่ถูกต้อง" }).default("FOOD"),
  durationMinutes: z
    .union([z.literal(""), z.null(), z.undefined(), z.coerce.number({ error: "ระยะเวลาต้องเป็นตัวเลข" }).int("ระยะเวลาต้องเป็นจำนวนเต็ม (นาที)").min(5, "ระยะเวลาอย่างน้อย 5 นาที").max(600, "ระยะเวลาไม่เกิน 600 นาที")])
    .transform((v) => (v === "" || v === null || v === undefined ? undefined : v)),
  /// ประเภทครัว (Phase 19) — "" = ไม่ระบุ · action ต้องเช็คเองว่า id เป็นของร้านนี้ (FK จากฟอร์ม กติกาข้อ 5)
  stationId: z
    .string()
    .trim()
    .max(64, "ประเภทครัวไม่ถูกต้อง")
    .nullish()
    .transform((v) => (v === "" || v === null ? undefined : v)),
}).superRefine((v, ctx) => {
  if (v.itemType === "SERVICE" && v.durationMinutes === undefined) {
    ctx.addIssue({ code: "custom", path: ["durationMinutes"], message: "โปรแกรมนวดต้องระบุระยะเวลา (นาที)" })
  }
})

/// ประเภทครัว / สถานีปรุง (Phase 19)
export const kitchenStationSchema = z.object({
  id: z.string().trim().min(1).optional(),
  name: z.string({ error: "กรุณากรอกชื่อประเภทครัว" }).trim().min(1, "กรุณากรอกชื่อประเภทครัว").max(40, "ชื่อประเภทครัวยาวเกินไป (สูงสุด 40 ตัวอักษร)"),
  sortOrder: z.coerce.number({ error: "ลำดับต้องเป็นตัวเลข" }).int("ลำดับต้องเป็นจำนวนเต็ม").min(0, "ลำดับต้องไม่ติดลบ").max(999, "ลำดับสูงเกินไป").default(0),
})

// ───────────────── payment confirmation ของ SCB (Phase 10) ─────────────────

/// payload ที่ SCB POST มาที่ปลายทาง payment confirmation
///
/// รับเฉพาะฟิลด์ที่เราใช้ตัดสินใจ ที่เหลือปล่อยผ่าน (ธนาคารส่งฟิลด์ต่างกันตามชนิดการชำระเงิน)
/// **ห้ามเชื่อ payload นี้ตรง ๆ** — SCB ไม่แนบ signature หรือ credential ใด ๆ มาเลย
/// ต้องเอา billPaymentRef1 ไปถามกลับที่ธนาคารด้วย inquireBillPayment() ก่อนปิดบิลเสมอ
export const scbPaymentConfirmationSchema = z.object({
  transactionId: z.string({ error: "ต้องมี transactionId" }).trim().min(1, "ต้องมี transactionId").max(120),
  billPaymentRef1: z.string({ error: "ต้องมี billPaymentRef1" }).trim().min(1, "ต้องมี billPaymentRef1").max(20),
  amount: z.coerce.number({ error: "amount ต้องเป็นตัวเลข" }).min(0).max(9_999_999),
  /// yyyy-MM-ddThh:mm:ss.sss±hh:mm — ใช้ดึงวันที่ไปถาม inquiry (ธนาคารบังคับให้ระบุ transactionDate)
  transactionDateandTime: z.string().trim().min(1).optional(),
  billPaymentRef2: z.string().trim().max(20).optional(),
  billPaymentRef3: z.string().trim().max(20).optional(),
  currencyCode: z.string().trim().max(10).optional(),
})

// ───────────────────── สมาชิกร้าน (Phase 13) ─────────────────────

/// ปิด/เปิด/ลบร้าน (2026-09-30) — `confirmName` ต้องพิมพ์ชื่อร้านให้ตรง (ตรวจกับชื่อจริงใน action) กันกดผิดร้าน
export const storeLifecycleSchema = z.object({
  storeId: requiredId("ไม่พบร้านนี้"),
  confirmName: z.string({ error: "กรุณาพิมพ์ชื่อร้านเพื่อยืนยัน" }).trim().default(""),
  reason: z.string({ error: "เหตุผลไม่ถูกต้อง" }).trim().max(200, "เหตุผลยาวเกินไป (ไม่เกิน 200 ตัวอักษร)").default(""),
})

export const storeSwitchSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการสลับไป"),
})

export const userIdSchema = z.object({
  userId: requiredId("ไม่พบผู้ใช้ที่ต้องการแก้ไข"),
})

export const storeMemberRoleSchema = z.object({
  userId: requiredId("ไม่พบผู้ใช้ที่ต้องการแก้ไข"),
  role: z.enum(["OWNER", "STAFF"], { message: "บทบาทในร้านไม่ถูกต้อง" }),
})

// ───────────────────── Onboarding + คำเชิญ (Phase 14a) ─────────────────────

/// slug ที่ชนกับ route/ความหมายพิเศษ — ไม่ให้ร้านใช้ (default = ร้านที่ migrate มาจาก v1)
export const RESERVED_STORE_SLUGS = ["default", "admin", "api", "order", "login", "register", "onboarding", "invite"] as const

export const createStoreSchema = z.object({
  name: z.string().trim().min(2, "ชื่อร้านต้องมีอย่างน้อย 2 ตัวอักษร").max(60, "ชื่อร้านยาวเกินไป (ไม่เกิน 60 ตัวอักษร)"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,30}$/, "รหัสร้าน (slug) ต้องเป็น a-z, 0-9 หรือ - ยาว 3–30 ตัว")
    .refine((v) => !v.startsWith("-") && !v.endsWith("-"), "รหัสร้านต้องไม่ขึ้นต้นหรือลงท้ายด้วย -")
    .refine((v) => !(RESERVED_STORE_SLUGS as readonly string[]).includes(v), "รหัสร้านนี้สงวนไว้สำหรับระบบ กรุณาใช้ชื่ออื่น"),
  themeColor: hexColor,
  /// Phase 14c: "on" = สร้างเป็นสาขาใต้แบรนด์ของผู้ใช้ · copyMenuFromStoreId = คัดลอกเมนูจากสาขานั้นแทนเมนูตัวอย่าง
  joinBrand: z.union([z.literal("on"), z.literal("")]).nullish().transform((v) => v === "on"),
  copyMenuFromStoreId: z.string().trim().max(64).nullish().transform((v) => v || null),
  /// ใส่เมนูตัวอย่าง 3 รายการให้ลองใช้ไหม (2026-09-17) — "off" = ไม่ใส่ · ไม่ส่งมา = ใส่ (ของเดิม) · ถูกข้ามเมื่อคัดลอกเมนู
  sampleMenu: z.union([z.literal("on"), z.literal("off"), z.literal("")]).nullish().transform((v) => v !== "off"),
  /// ร้านนวด/สปา (Phase 20) — "on" = เปิดตัวเลือกร้านนวดตั้งแต่สร้าง + ใส่ตัวอย่างโปรแกรม/ห้อง/พนักงานนวด (เมื่อใส่ตัวอย่าง)
  spa: z.union([z.literal("on"), z.literal("")]).nullish().transform((v) => v === "on"),
})

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email("รูปแบบอีเมลไม่ถูกต้อง").max(254, "อีเมลยาวเกินไป"),
  role: z.enum(["OWNER", "STAFF"], { message: "บทบาทในร้านไม่ถูกต้อง" }),
})

/// ชื่อผู้ใช้ล็อกอินของพนักงานที่เจ้าของร้านสร้างให้ — ตรงกับกติกาของปลั๊กอิน username (3–30 ตัว a-z 0-9 _ .) และเก็บเป็นตัวพิมพ์เล็ก
const staffUsername = z
  .string({ error: "กรุณากรอกชื่อผู้ใช้" })
  .trim()
  .toLowerCase()
  .min(3, "ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร")
  .max(30, "ชื่อผู้ใช้ยาวเกินไป (ไม่เกิน 30 ตัวอักษร)")
  .regex(/^[a-z0-9_.]+$/, "ชื่อผู้ใช้ใช้ได้เฉพาะ a-z ตัวเลข _ และ . เท่านั้น")

const staffPassword = z
  .string({ error: "กรุณากรอกรหัสผ่าน" })
  .min(8, "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร")
  .max(128, "รหัสผ่านยาวเกินไป (ไม่เกิน 128 ตัวอักษร)")

export const createStaffAccountSchema = z.object({
  name: z.string({ error: "กรุณากรอกชื่อพนักงาน" }).trim().min(1, "กรุณากรอกชื่อพนักงาน").max(80, "ชื่อยาวเกินไป (ไม่เกิน 80 ตัวอักษร)"),
  username: staffUsername,
  password: staffPassword,
  /// ว่าง = ยังไม่กำหนดบทบาท (เข้าได้เฉพาะ /settings จนกว่าเจ้าของจะกำหนด) · ต้องเป็น Role ของร้านนี้ — action เช็คเอง
  roleId: z.string().trim().nullish().transform((v) => (v ? v : null)),
})

export const resetStaffPasswordSchema = z.object({
  userId: requiredId("ไม่พบพนักงานที่ต้องการรีเซ็ตรหัสผ่าน"),
  password: staffPassword,
})

export const inviteIdSchema = z.object({
  id: requiredId("ไม่พบคำเชิญที่ต้องการยกเลิก"),
})

/// token ดิบจาก URL — 32 ไบต์ base64url = 43 ตัว · ตรวจรูปแบบก่อน hash เพื่อไม่ต้องยิง DB กับค่าขยะ
export const inviteTokenSchema = z.object({
  token: z.string().trim().regex(/^[A-Za-z0-9_-]{32,64}$/, "ลิงก์คำเชิญไม่ถูกต้อง"),
})

/// ตอบรับได้ 2 ทาง: token จากลิงก์ในอีเมล หรือ inviteId จากรายการคำเชิญค้างบน /no-store (ลิงก์หายระหว่างสมัคร)
export const acceptInviteSchema = z
  .object({
    token: z.string().trim().optional().transform((v) => (v === "" ? undefined : v)),
    inviteId: z.string().trim().optional().transform((v) => (v === "" ? undefined : v)),
  })
  .refine((v) => Boolean(v.token || v.inviteId), { message: "ไม่พบคำเชิญที่ต้องการตอบรับ" })
  .refine((v) => !v.token || /^[A-Za-z0-9_-]{32,64}$/.test(v.token), { message: "ลิงก์คำเชิญไม่ถูกต้อง", path: ["token"] })

/// เปิด/ปิดโมดูลต่อร้าน (2026-09-30 · ผู้ดูแลแพลตฟอร์ม) — `disabled` = รายการโมดูลที่ปิด (ว่าง = ได้ครบ)
export const storeModulesSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการแก้ไข"),
  disabled: z.array(z.enum(["SPA", "INVENTORY", "CRM", "REPORTS"], { message: "โมดูลไม่ถูกต้อง" })),
})

export const storeStatusSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการแก้ไข"),
  status: z.enum(["ACTIVE", "SUSPENDED"], { message: "สถานะร้านไม่ถูกต้อง" }),
})

// ───────────────────── ค่าใช้งานแบบต่ออายุ (Phase 14b) ─────────────────────

const planTierEnum = z.enum(["S", "M", "L", "XL"], { message: "ระดับแพ็กเกจไม่ถูกต้อง" })

export const claimTrialSchema = z.object({
  promptPayId: z.string({ error: "กรุณากรอกเลขพร้อมเพย์ของร้าน" }).trim().min(10, "กรุณากรอกเลขพร้อมเพย์ของร้าน").max(32, "เลขพร้อมเพย์ยาวเกินไป"),
})

export const renewalRequestSchema = z.object({
  planCode: z.string({ error: "กรุณาเลือกแพ็กเกจ" }).trim().regex(/^[A-Z]{1,2}-[A-Z]\d{1,2}$/, "รหัสแพ็กเกจไม่ถูกต้อง"),
})

export const upgradeRequestSchema = z.object({
  tier: planTierEnum,
})

export const subscriptionIdSchema = z.object({
  id: requiredId("ไม่พบรายการค่าใช้งานที่ต้องการ"),
})

export const confirmSubscriptionSchema = z.object({
  id: requiredId("ไม่พบรายการค่าใช้งานที่ต้องการยืนยัน"),
  paymentReference: z
    .string({ error: "กรุณากรอกเลขอ้างอิงจากธนาคาร" })
    .trim()
    .min(4, "เลขอ้างอิงจากธนาคารต้องมีอย่างน้อย 4 ตัว")
    .max(64, "เลขอ้างอิงยาวเกินไป"),
})

export const voidSubscriptionSchema = z.object({
  id: requiredId("ไม่พบรายการค่าใช้งานที่ต้องการยกเลิก"),
  reason: z.string({ error: "กรุณาระบุเหตุผล" }).trim().min(3, "กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร").max(200, "เหตุผลยาวเกินไป"),
})

export const grantCustomDaysSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการเติมวัน"),
  days: z.coerce.number({ error: "จำนวนวันต้องเป็นตัวเลข" }).int("จำนวนวันต้องเป็นจำนวนเต็ม").min(1, "อย่างน้อย 1 วัน").max(3650, "ไม่เกิน 3650 วัน"),
  tier: planTierEnum.optional(),
  note: z.string({ error: "กรุณาระบุหมายเหตุ" }).trim().min(3, "กรุณาระบุหมายเหตุอย่างน้อย 3 ตัวอักษร").max(200, "หมายเหตุยาวเกินไป"),
})

export const setTableLimitSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการแก้ไข"),
  tableLimit: z.coerce.number({ error: "เพดานโต๊ะต้องเป็นตัวเลข" }).int("เพดานโต๊ะต้องเป็นจำนวนเต็ม").min(1, "อย่างน้อย 1 โต๊ะ").max(1000, "ไม่เกิน 1000 โต๊ะ"),
  note: z.string({ error: "กรุณาระบุหมายเหตุ" }).trim().min(3, "กรุณาระบุหมายเหตุอย่างน้อย 3 ตัวอักษร").max(200, "หมายเหตุยาวเกินไป"),
})

/// ออกแพ็กเกจ version ใหม่ — code เดิม = แทนที่ version ก่อน · code ใหม่ = version 1
export const publishPlanSchema = z.object({
  code: z.string({ error: "กรุณากรอกรหัสแพ็กเกจ" }).trim().toUpperCase().regex(/^[A-Z]{1,2}-[A-Z]\d{1,2}$/, "รหัสต้องเป็นรูปแบบ เช่น S-D7, M-M3"),
  name: z.string({ error: "กรุณากรอกชื่อแพ็กเกจ" }).trim().min(2, "ชื่อแพ็กเกจสั้นเกินไป").max(60, "ชื่อแพ็กเกจยาวเกินไป"),
  tier: planTierEnum,
  tableLimit: z.coerce.number({ error: "เพดานโต๊ะต้องเป็นตัวเลข" }).int().min(1, "อย่างน้อย 1 โต๊ะ").max(1000, "ไม่เกิน 1000 โต๊ะ"),
  durationDays: z.coerce.number({ error: "จำนวนวันต้องเป็นตัวเลข" }).int().min(1, "อย่างน้อย 1 วัน").max(3650, "ไม่เกิน 3650 วัน"),
  ratePerDay: z.coerce.number({ error: "เรตต่อวันต้องเป็นตัวเลข" }).min(0, "เรตต่อวันติดลบไม่ได้").max(100000, "เรตต่อวันสูงเกินไป"),
  price: z.coerce.number({ error: "ราคาสุทธิต้องเป็นตัวเลข" }).min(0, "ราคาติดลบไม่ได้").max(10_000_000, "ราคาสูงเกินไป"),
  sortOrder: z.coerce.number({ error: "ลำดับต้องเป็นตัวเลข" }).int().min(0).max(999).default(0),
})

export const planCodeSchema = z.object({
  code: z.string({ error: "ไม่พบรหัสแพ็กเกจ" }).trim().toUpperCase().min(1, "ไม่พบรหัสแพ็กเกจ").max(20),
})

// ───────────────────── ร้านหลายสาขา / Brand (Phase 14c) ─────────────────────

const brandName = z
  .string({ error: "กรุณากรอกชื่อแบรนด์" })
  .trim()
  .min(2, "ชื่อแบรนด์ต้องมีอย่างน้อย 2 ตัวอักษร")
  .max(60, "ชื่อแบรนด์ยาวเกินไป (ไม่เกิน 60 ตัวอักษร)")

export const createBrandSchema = z.object({
  name: brandName,
  /// สาขาที่จะดึงเข้าแบรนด์ทันที (เลือกได้หลายร้าน · ว่างได้) — ต้องเป็น OWNER ของทุกร้านที่เลือก
  storeIds: z.array(requiredId("ไม่พบร้านที่เลือก")).max(50, "เลือกร้านได้ไม่เกิน 50 ร้านต่อครั้ง"),
  logoUrl: imageUrl,
})

export const renameBrandSchema = z.object({ name: brandName })

export const brandLogoSchema = z.object({ logoUrl: imageUrl })

export const attachStoreToBrandSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการดึงเข้าแบรนด์"),
})

export const copyMenuSchema = z.object({
  sourceStoreId: requiredId("กรุณาเลือกสาขาต้นทางที่จะคัดลอกเมนู"),
})

/// รายการในใบจ่ายรวม — ฟอร์มส่งมาเป็น "storeId|planCode" ต่อสาขา
export const brandBatchSchema = z.object({
  items: z
    .array(
      z.object({
        storeId: requiredId("ไม่พบสาขาในรายการ"),
        planCode: z.string({ error: "กรุณาเลือกแพ็กเกจ" }).trim().regex(/^[A-Z]{1,2}-[A-Z]\d{1,2}$/, "รหัสแพ็กเกจไม่ถูกต้อง"),
      }),
    )
    .min(1, "เลือกอย่างน้อย 1 สาขา")
    .max(50, "จ่ายรวมได้ไม่เกิน 50 สาขาต่อใบ")
    .refine((items) => new Set(items.map((i) => i.storeId)).size === items.length, "มีสาขาซ้ำกันในรายการ"),
})

export const batchIdSchema = z.object({
  batchId: requiredId("ไม่พบใบจ่ายรวมที่ต้องการ"),
})

export const confirmBatchSchema = z.object({
  batchId: requiredId("ไม่พบใบจ่ายรวมที่ต้องการยืนยัน"),
  paymentReference: z
    .string({ error: "กรุณากรอกเลขอ้างอิงจากธนาคาร" })
    .trim()
    .min(4, "เลขอ้างอิงจากธนาคารต้องมีอย่างน้อย 4 ตัว")
    .max(64, "เลขอ้างอิงยาวเกินไป"),
})

export const voidBatchSchema = z.object({
  batchId: requiredId("ไม่พบใบจ่ายรวมที่ต้องการยกเลิก"),
  reason: z.string({ error: "กรุณาระบุเหตุผล" }).trim().min(3, "กรุณาระบุเหตุผลอย่างน้อย 3 ตัวอักษร").max(200, "เหตุผลยาวเกินไป"),
})

// ───────────────────── บัญชีรับเงินของร้าน (Phase 15a) ─────────────────────

/// ฝั่งเจ้าของร้าน — เลือกได้เฉพาะโหมดพร้อมเพย์ตรง (ก) · ก+ รอ 15b · ข ให้ผู้ดูแลตั้ง (setStorePaymentMode)
export const paymentConfigSchema = z.object({
  paymentMode: z.enum(["PROMPTPAY_DIRECT", "PROMPTPAY_SLIP", "SCB_BILLER"], { error: "กรุณาเลือกวิธีรับเงิน" }),
  promptPayId: z.string().trim().max(32, "เลขพร้อมเพย์ยาวเกินไป").default(""),
  accountName: z.string().trim().max(100, "ชื่อบัญชียาวเกินไป").default(""),
  bankAccountNumber: z
    .string()
    .trim()
    .max(20, "เลขบัญชียาวเกินไป")
    .refine((v) => v === "" || /^[0-9-]{6,20}$/.test(v), "เลขบัญชีต้องเป็นตัวเลข (ใส่ - ได้)")
    .default(""),
})

/// ฝั่งผู้ดูแลแพลตฟอร์ม — เปลี่ยนโหมดให้ร้านใดก็ได้ (รวม SCB_BILLER)
export const adminPaymentModeSchema = z.object({
  storeId: requiredId("ไม่พบร้านที่ต้องการตั้งค่า"),
  paymentMode: z.enum(["PROMPTPAY_DIRECT", "PROMPTPAY_SLIP", "SCB_BILLER"], { error: "กรุณาเลือกวิธีรับเงิน" }),
})

// ───────────────────── SCB Open API ต่อร้าน (Phase 15c) ─────────────────────

/// key/secret เว้นว่างได้เมื่อแก้ค่าอื่นโดยไม่พิมพ์ซ้ำ (action จะคงค่าเดิมที่เข้ารหัสไว้)
export const scbCredentialsSchema = z.object({
  environment: z.enum(["production", "sandbox"], { error: "กรุณาเลือกสภาพแวดล้อมของ SCB" }),
  apiKey: z.string().trim().max(200, "API key ยาวเกินไป").default(""),
  apiSecret: z.string().trim().max(200, "API secret ยาวเกินไป").default(""),
  billerId: z
    .string({ error: "กรุณากรอก Biller ID" })
    .trim()
    .regex(/^\d{10,20}$/, "Biller ID ต้องเป็นตัวเลข 10–20 หลัก"),
  ref3Prefix: z
    .string({ error: "กรุณากรอก ref3 prefix" })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,8}$/, "ref3 prefix ต้องเป็น A-Z/0-9 ยาว 2–8 ตัว ตามที่ SCB กำหนดให้"),
})

// ───────────────────── ร้านนวด (Phase 20) ─────────────────────

/// พนักงานนวด — code เช่น "001" unique ต่อร้าน · skills = id ของประเภทบริการ (KitchenStation) เช็คว่าเป็นของร้านใน action
export const therapistSchema = z.object({
  id: z.string().trim().min(1).optional(),
  code: z
    .string({ error: "กรุณากรอกรหัสพนักงาน" })
    .trim()
    .min(1, "กรุณากรอกรหัสพนักงาน")
    .max(12, "รหัสพนักงานยาวเกินไป (ไม่เกิน 12 ตัวอักษร)")
    .regex(/^[A-Za-z0-9\-]+$/, "รหัสพนักงานใช้ได้เฉพาะตัวอักษรอังกฤษ ตัวเลข และขีด (-)"),
  name: z.string({ error: "กรุณากรอกชื่อพนักงาน" }).trim().min(1, "กรุณากรอกชื่อพนักงาน").max(80, "ชื่อยาวเกินไป"),
  nickname: z.string().trim().max(40, "ชื่อเล่นยาวเกินไป").nullish().transform((v) => (v ? v : undefined)),
  phone: z
    .string()
    .trim()
    .max(20, "เบอร์โทรยาวเกินไป")
    .regex(/^[0-9+\-\s]*$/, "เบอร์โทรใช้ได้เฉพาะตัวเลข")
    .nullish()
    .transform((v) => (v ? v : undefined)),
  gender: z.enum(["F", "M", "OTHER", ""], { error: "เพศไม่ถูกต้อง" }).nullish().transform((v) => (v ? v : undefined)),
  startedAt: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "รูปแบบวันเริ่มงานไม่ถูกต้อง")
    .nullish()
    .transform((v) => (v ? v : undefined)),
  note: z.string().trim().max(300, "หมายเหตุยาวเกินไป").nullish().transform((v) => (v ? v : undefined)),
  imageUrl: z
    .string()
    .trim()
    .max(500, "ลิงก์รูปยาวเกินไป")
    .refine((v) => v === "" || /^(https?:\/\/|\/)/.test(v), "ลิงก์รูปต้องขึ้นต้นด้วย http://, https:// หรือ /")
    .nullish()
    .transform((v) => (v ? v : null)),
  isActive: z.coerce.boolean(),
  /// รายการ id คั่นด้วยจุลภาค
  skillIds: z
    .string()
    .nullish()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []))
    .pipe(z.array(z.string().max(64)).max(30, "เลือกทักษะมากเกินไป")),
})

/// มอบหมาย/เปลี่ยนพนักงานนวดให้บรรทัดบริการที่ยังไม่เสร็จ
export const assignTherapistSchema = z.object({
  id: requiredId("ไม่พบรายการบริการ"),
  therapistId: requiredId("กรุณาเลือกพนักงานนวด"),
})

// ───────────────────── ร้านนวด — กะ + การจอง (Phase 20b) ─────────────────────

const dayKeyField = (label: string) =>
  z.string({ error: label }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, label)

const timeField = (label: string) =>
  z.string({ error: label }).trim().regex(/^\d{1,2}:\d{2}$/, label)

/// กะรายวันของพนักงานนวด — `isOff` = หยุด (เวลาถูกมองข้าม แต่ยังต้องส่งค่าที่ผ่านรูปแบบมา)
export const shiftSchema = z
  .object({
    therapistId: requiredId("กรุณาเลือกพนักงานนวด"),
    workDate: dayKeyField("รูปแบบวันที่ไม่ถูกต้อง"),
    startTime: timeField("รูปแบบเวลาเข้างานไม่ถูกต้อง (เช่น 09:00)"),
    endTime: timeField("รูปแบบเวลาออกงานไม่ถูกต้อง (เช่น 20:00)"),
    isOff: z.coerce.boolean(),
    note: z.string().trim().max(200, "หมายเหตุยาวเกินไป").nullish().transform((v) => (v ? v : undefined)),
  })
  .refine((v) => v.isOff || v.startTime < v.endTime, {
    message: "เวลาออกงานต้องอยู่หลังเวลาเข้างาน",
    path: ["endTime"],
  })

/// คัดลอกกะของวันหนึ่งไปหลายวัน — ใช้ทั้งปุ่ม "คัดลอกไปทั้งสัปดาห์" และ "คัดลอกไปสัปดาห์หน้า"
export const copyShiftsSchema = z.object({
  sourceDate: dayKeyField("รูปแบบวันต้นทางไม่ถูกต้อง"),
  targetDates: z
    .string()
    .nullish()
    .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []))
    .pipe(
      z
        .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันปลายทางไม่ถูกต้อง"))
        .min(1, "กรุณาเลือกวันปลายทางอย่างน้อย 1 วัน")
        .max(31, "คัดลอกได้ครั้งละไม่เกิน 31 วัน"),
    ),
})

/// จองล่วงหน้า — พนักงานบังคับตั้งแต่จอง (ลูกค้ามักขอชื่อคนเดิม) · ห้องเลือกทีหลังตอนเช็กอินได้
export const bookingSchema = z.object({
  id: z.string().trim().min(1).optional(),
  customerName: z
    .string({ error: "กรุณากรอกชื่อลูกค้า" })
    .trim()
    .min(1, "กรุณากรอกชื่อลูกค้า")
    .max(80, "ชื่อลูกค้ายาวเกินไป"),
  customerPhone: z
    .string()
    .trim()
    .max(20, "เบอร์โทรยาวเกินไป")
    .regex(/^[0-9+\-\s]*$/, "เบอร์โทรใช้ได้เฉพาะตัวเลข")
    .nullish()
    .transform((v) => (v ? v : undefined)),
  menuItemId: requiredId("กรุณาเลือกโปรแกรมนวด"),
  therapistId: requiredId("กรุณาเลือกพนักงานนวด"),
  tableId: z.string().trim().nullish().transform((v) => (v ? v : undefined)),
  bookingDate: dayKeyField("รูปแบบวันที่จองไม่ถูกต้อง"),
  startTime: timeField("รูปแบบเวลาจองไม่ถูกต้อง (เช่น 13:30)"),
  note: z.string().trim().max(300, "หมายเหตุยาวเกินไป").nullish().transform((v) => (v ? v : undefined)),
})

/// เช็กอิน — ต้องมีห้องเสมอ (ห้องคือที่ที่ session เปิด) แม้ตอนจองจะยังไม่ได้เลือกไว้
export const bookingCheckInSchema = z.object({
  id: requiredId("ไม่พบการจองที่ต้องการ"),
  tableId: requiredId("กรุณาเลือกห้องนวด"),
})

export const bookingCancelSchema = z.object({
  id: requiredId("ไม่พบการจองที่ต้องการ"),
  reason: z.string().trim().max(200, "เหตุผลยาวเกินไป").nullish().transform((v) => (v ? v : undefined)),
})

// ───────────────────── เอกสารคลัง รับ/เบิก/ปรับ (Phase 21) ─────────────────────

/// เพดานบรรทัดต่อเอกสาร — กันฟอร์มที่ส่งมาใหญ่ผิดปกติจนทรานแซคชันยาวและล็อกสินค้าค้าง
const MAX_DOC_LINES = 200

const optionalText = (label: string, max: number) =>
  z
    .string({ error: `${label}ไม่ถูกต้อง` })
    .trim()
    .max(max, `${label}ยาวเกินไป`)
    .optional()
    .transform((v) => (v ? v : undefined))

const docDateField = z
  .string({ error: "กรุณาเลือกวันที่เอกสาร" })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่เอกสารไม่ถูกต้อง")

/// สินค้าเดียวกันห้ามซ้ำในเอกสาร — ให้รวมเป็นบรรทัดเดียว (ใบปรับยิ่งต้องไม่ซ้ำ เพราะยอดที่นับได้มีค่าเดียว)
function noDuplicateProducts<T extends { productId: string }>(lines: T[], ctx: z.RefinementCtx) {
  const seen = new Set<string>()
  lines.forEach((line, index) => {
    if (seen.has(line.productId)) {
      ctx.addIssue({ code: "custom", path: [index, "productId"], message: "มีสินค้าซ้ำในเอกสาร — รวมเป็นบรรทัดเดียว" })
    }
    seen.add(line.productId)
  })
}

const docLineProduct = z.string({ error: "กรุณาเลือกสินค้า" }).trim().min(1, "กรุณาเลือกสินค้า")

export const receiptLineSchema = z.object({
  productId: docLineProduct,
  quantity: positiveInt("จำนวนรับ"),
  // ราคาทุนไม่บังคับ — ว่าง/ไม่ส่ง = ไม่ได้กรอก (ไม่ใช่ 0)
  unitCost: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce
      .number({ error: "ราคาทุนต้องเป็นตัวเลข" })
      .min(0, "ราคาทุนต้องไม่ติดลบ")
      .max(MAX_MONEY, "ราคาทุนสูงเกินไป")
      .optional(),
  ),
  // (21d) จำนวน "รับครั้งนี้" ของฟอร์มตารางเดียว — ใช้เฉพาะตอนกด "บันทึก + รับสินค้า" · ว่าง = ไม่ได้กรอก
  receiveQty: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    nonNegativeInt("จำนวนรับครั้งนี้").optional(),
  ),
})

export const issueLineSchema = z.object({
  productId: docLineProduct,
  quantity: positiveInt("จำนวนเบิก"),
})

export const adjustLineSchema = z.object({
  productId: docLineProduct,
  countedQty: nonNegativeInt("ยอดที่นับได้"),
})

const linesOf = <T extends z.ZodType<{ productId: string }>>(line: T) =>
  z
    .array(line, { error: "รายการสินค้าไม่ถูกต้อง" })
    .min(1, "กรุณาเพิ่มสินค้าอย่างน้อย 1 รายการ")
    .max(MAX_DOC_LINES, `เอกสารหนึ่งใบมีได้ไม่เกิน ${MAX_DOC_LINES} รายการ`)
    .superRefine(noDuplicateProducts)

export const stockReceiptSchema = z.object({
  docDate: docDateField,
  supplierName: optionalText("ชื่อผู้ขาย", 120),
  referenceNo: optionalText("เลขที่อ้างอิง", 60),
  note: optionalText("หมายเหตุ", 300),
  lines: linesOf(receiptLineSchema),
})

export const stockIssueSchema = z.object({
  docDate: docDateField,
  requesterName: z
    .string({ error: "กรุณากรอกชื่อผู้เบิก" })
    .trim()
    .min(1, "กรุณากรอกชื่อผู้เบิก")
    .max(80, "ชื่อผู้เบิกยาวเกินไป"),
  note: optionalText("หมายเหตุ", 300),
  lines: linesOf(issueLineSchema),
})

export const stockAdjustSchema = z.object({
  docDate: docDateField,
  reason: z
    .string({ error: "กรุณาระบุเหตุผลการปรับยอด" })
    .trim()
    .min(1, "กรุณาระบุเหตุผลการปรับยอด")
    .max(120, "เหตุผลยาวเกินไป"),
  note: optionalText("หมายเหตุ", 300),
  lines: linesOf(adjustLineSchema),
})

export const voidStockDocSchema = z.object({
  id: z.string({ error: "ไม่พบเอกสาร" }).trim().min(1, "ไม่พบเอกสาร"),
  reason: z
    .string({ error: "กรุณาระบุเหตุผลที่ยกเลิก" })
    .trim()
    .min(1, "กรุณาระบุเหตุผลที่ยกเลิก")
    .max(200, "เหตุผลยาวเกินไป"),
})

// ───────────────────── ใบรับแบบร่าง + รับหลายรอบ (Phase 21d) ─────────────────────

const docId = z.string({ error: "ไม่พบเอกสาร" }).trim().min(1, "ไม่พบเอกสาร")
const lineIdField = z.string({ error: "ไม่พบรายการในเอกสาร" }).trim().min(1, "ไม่พบรายการในเอกสาร")

/// แก้ใบรับ — บรรทัดเดิมส่ง `lineId` มาด้วย (ไม่มี = บรรทัดใหม่) · ด่านเรื่องบรรทัดที่รับแล้วอยู่ที่ lib/stock-docs.ts
export const stockReceiptEditSchema = stockReceiptSchema.extend({
  id: docId,
  lines: linesOf(
    receiptLineSchema.extend({
      lineId: z.string().trim().optional().transform((v) => (v ? v : undefined)),
    }),
  ),
})

export const receiveRoundSchema = z.object({
  documentId: docId,
  receivedDate: z
    .string({ error: "กรุณาเลือกวันที่รับสินค้า" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "รูปแบบวันที่รับสินค้าไม่ถูกต้อง"),
  referenceNo: optionalText("เลขที่ใบส่งของ", 60),
  note: optionalText("หมายเหตุ", 300),
  lines: z
    .array(z.object({ lineId: lineIdField, quantity: nonNegativeInt("จำนวนรับ") }), { error: "รายการรับไม่ถูกต้อง" })
    .max(MAX_DOC_LINES, `เอกสารหนึ่งใบมีได้ไม่เกิน ${MAX_DOC_LINES} รายการ`)
    .refine((lines) => lines.some((line) => line.quantity > 0), "กรุณากรอกจำนวนรับอย่างน้อย 1 รายการ")
    .refine((lines) => new Set(lines.map((line) => line.lineId)).size === lines.length, "มีรายการซ้ำในรอบรับ"),
})

const actionReason = (label: string) =>
  z
    .string({ error: `กรุณาระบุ${label}` })
    .trim()
    .min(1, `กรุณาระบุ${label}`)
    .max(200, "เหตุผลยาวเกินไป")

export const voidReceiptRoundSchema = z.object({ id: docId, reason: actionReason("เหตุผลที่ยกเลิกรอบรับ") })

export const cancelLineRemainingSchema = z.object({
  lineId: lineIdField,
  quantity: positiveInt("จำนวนที่ยกเลิก"),
  reason: actionReason("เหตุผลที่ยกเลิกยอดค้าง"),
})

export const restoreLineRemainingSchema = z.object({ lineId: lineIdField })

export const closeReceiptSchema = z.object({ id: docId, reason: actionReason("เหตุผลที่ปิดใบรับ") })

export type StockReceiptInput = z.infer<typeof stockReceiptSchema>
export type StockReceiptEditInput = z.infer<typeof stockReceiptEditSchema>
export type ReceiveRoundInput = z.infer<typeof receiveRoundSchema>
export type StockIssueInput = z.infer<typeof stockIssueSchema>
export type StockAdjustInput = z.infer<typeof stockAdjustSchema>

/// คำถามถึงผู้ช่วย AI (Phase 22) — รับเฉพาะข้อความ user/assistant ไม่รับ system หรือผลของ tool จากเบราว์เซอร์
export const assistantRequestSchema = z.object({
  storeId: z.string().min(1, "ไม่พบร้าน"),
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.object({ role: z.literal("user"), content: z.string().trim().min(1, "กรุณาพิมพ์คำถาม").max(1000, "คำถามยาวเกินไป") }),
        z.object({ role: z.literal("assistant"), content: z.string().max(8000, "ประวัติแชตยาวเกินไป") }),
      ]),
    )
    .min(1, "กรุณาพิมพ์คำถาม")
    .max(12, "ประวัติแชตยาวเกินไป")
    .refine((list) => list[list.length - 1]?.role === "user", "ข้อความสุดท้ายต้องเป็นคำถาม"),
})
