# StockApp — Software Specification (รวม POS)

> ระบบคลังสินค้าเบิกจ่าย + ขายหน้าร้าน (Inventory / Stock Management + Point of Sale)
> เอกสารนี้รวม spec หลักของ StockApp เข้ากับส่วนขยาย POS เป็นไฟล์เดียว และเป็นสัญญาอ้างอิงหลักของการพัฒนา

- **สถานะ:** Draft v1.0 (รวมฉบับ)
- **วันที่:** 2026-08-18
- **Package manager:** pnpm

---

## 1. ภาพรวมระบบ (System Overview)

StockApp เป็นเว็บแอปพลิเคชันสำหรับจัดการคลังสินค้าเบิกจ่ายภายในองค์กร ช่วยให้ผู้ใช้บันทึกการรับสินค้าเข้า
(Stock In) และเบิกจ่ายสินค้าออก (Stock Out) พร้อมติดตามยอดคงเหลือแบบเรียลไทม์ และแจ้งเตือนเมื่อสินค้าใกล้หมด
นอกจากการเบิกจ่ายภายในแล้ว ระบบยังรองรับ **การขายหน้าร้าน (POS)** โดยยึดหลักว่า **การขายคือการเบิกจ่ายสต็อก
รูปแบบหนึ่ง** ไม่ใช่ระบบแยกต่างหาก — เมื่อพนักงาน checkout บิลขาย ระบบจะสร้างเอกสารการขาย (`Sale` + `SaleItem`)
และตัดสต็อกผ่านกลไกเดิมทั้งหมด (`StockTransaction(type=OUT)` + `prisma.$transaction` + การกันเบิกเกิน) ทำให้
ledger การเคลื่อนไหวสต็อกยังคงเป็นแหล่งความจริงเดียว (single source of truth) ทั้งสำหรับ Stock Out ที่เบิก
ด้วยมือและที่เกิดจากการขาย POS — Dashboard/Reports จึงถูกต้องเสมอโดยไม่ต้องเขียน logic คำนวณยอดคงเหลือซ้ำ

นอกจากนี้ ระบบยังรองรับ **การสั่งอาหารผ่านมือถือสำหรับร้านอาหารแบบ Table Service ("MJD Mobile Order")** เป็น
ช่องทางขายที่สอง (channel ที่สอง) คู่ขนานกับ POS หน้าร้านเดิม — ลูกค้าสแกน QR Code ที่โต๊ะเพื่อสั่งอาหารเองผ่าน
มือถือ ออร์เดอร์เข้าครัว/POS ทันที และเมื่อชำระเงินสำเร็จ (พร้อมเพย์/บัตรผ่านเครื่อง EDC) ระบบปิดโต๊ะอัตโนมัติ
พร้อมสร้างบิลเป็น `Sale` (`channel = MOBILE_ORDER`) ที่ไหลเข้า Dashboard/Reports/ประวัติการขายชุดเดียวกับ POS
หน้าร้าน — ใช้ Auth/User และกลไกออกบิลเดิมทั้งหมด ไม่ใช่ระบบแยกต่างหาก (รายละเอียดฟีเจอร์ดู F11–F22 ใน §5,
routes ดู [§6a](#6a-routes--ui-mjd-mobile-order))

### เป้าหมายหลัก
- จัดการข้อมูลสินค้า (Product) แบบครบวงจรพร้อมรหัส SKU ที่ไม่ซ้ำ
- บันทึกการเคลื่อนไหวสต็อก (Stock In / Stock Out) และคำนวณยอดคงเหลืออย่างถูกต้อง
- **ป้องกันการเบิกเกิน/ขายเกินจำนวนที่มีอยู่จริง** ด้วย transaction ที่ atomic
- ให้ภาพรวมสต็อกผ่าน Dashboard พร้อมแจ้งเตือนสินค้าใกล้หมด (reorder point)
- ขายสินค้าให้ลูกค้าหน้าร้านได้ผ่านหน้าจอ POS พร้อมออกใบเสร็จ และยกเลิกบิล (void) ได้ในวันเดียวกัน
- ให้ลูกค้าร้านอาหารสั่งอาหารเองผ่านการสแกน QR Code ที่โต๊ะ ติดตามสถานะออร์เดอร์ ชำระเงิน และปิดโต๊ะอัตโนมัติ
  (MJD Mobile Order)

### Tech Stack
| ชั้น | เทคโนโลยี |
|---|---|
| Framework | Next.js 16 (App Router) |
| ภาษา | TypeScript |
| ORM | Prisma |
| Database | PostgreSQL |
| UI | Tailwind CSS v4 + shadcn/ui |
| Package Manager | pnpm |
| Realtime (Staff/Kitchen/ลูกค้า) | **SSE** (`lib/realtime.ts` + route handler — ตัดสินใจ 2026-09-16 แทน Socket.IO ที่ต้องมี custom server) + polling สำรอง |
| แจ้งเตือนลูกค้า | LINE Messaging API |
| QR Code Generation | `qrcode` (npm) |
| การชำระเงินออนไลน์ | PromptPay Webhook (bank/provider ยืนยันอัตโนมัติ) |

### ขอบเขต (Scope)
- **In scope:** CRUD สินค้า, Stock In/Out, ยอดคงเหลือ, Dashboard, แจ้งเตือนใกล้หมด, **ระบบ Auth**
  (login/register + ยืนยันอีเมล/forgot-password/reset-password + guard ทุกหน้า), **ระบบ POS** (ตะกร้า + checkout,
  วิธีชำระเงิน CASH/TRANSFER/QR, ส่วนลดท้ายบิล, ใบเสร็จแสดง+พิมพ์ผ่าน browser, void บิลในวันเดียวกัน,
  ประวัติการขาย, ส่วนขยาย Dashboard/Reports สำหรับยอดขาย)
- **In scope (MJD Mobile Order):** สั่งอาหารผ่าน QR Code (Static/Dynamic), เมนูดิจิทัล + เมนูแนะนำ (สูงสุด 6
  รายการ), เรียกพนักงาน/เช็กบิล, ชำระเงิน PromptPay (webhook ยืนยันอัตโนมัติ) และ Card ผ่านเครื่อง EDC, ปิดโต๊ะ
  อัตโนมัติ, ผังโต๊ะ + รวมโต๊ะ, การแจ้งเตือนพนักงาน (พร้อมเวลาเปิดโต๊ะ/ระยะเวลาเปิดโต๊ะ), Kitchen Display System
  (+ fallback ร้านที่ไม่มี KDS), ยกเลิกรายการอาหารที่ยังไม่เริ่มปรุง, แจ้งเตือนลูกค้าผ่าน LINE, จัดการ QR Code,
  ตั้งค่าธีม/แบรนด์ (POS Manager), สมัครสมาชิก/สะสมแต้มอัตโนมัติ (CRM MVP)
- **Authentication ≠ Authorization:** v1 ทำเฉพาะ **การพิสูจน์ตัวตน** (ใครเข้าระบบได้) — **ยังไม่ทำการแบ่งสิทธิ์**
  (ใครทำอะไรได้) ผู้ใช้ทุกคนที่ล็อกอินสำเร็จเข้าถึงได้ทุกหน้าและทำได้ทุก action เท่ากัน
- **Out of scope (v1):** **ระบบสิทธิ์ผู้ใช้ (Role-Based Permission)** และรายการอื่น ๆ — ดูรายละเอียดครบใน
  [7. Out of Scope](#7-out-of-scope-v1) — ออกแบบ schema/โครงสร้างให้ต่อยอดฟีเจอร์เหล่านี้ได้ในอนาคต

---

## 2. Data Model

### Category
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `name` | String | **unique**, required | ชื่อหมวดหมู่สินค้า เช่น เครื่องเขียน, อุปกรณ์ไฟฟ้า |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

### Product
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String / Int | PK | รหัสภายในระบบ |
| `sku` | String | **unique**, required | รหัสสินค้า เช่น `SKU-1001` |
| `name` | String | required | ชื่อสินค้า |
| `categoryId` | String | required, FK → Category | หมวดหมู่สินค้า (เลือกจากรายการที่มีอยู่ ไม่พิมพ์อิสระ) |
| `unit` | String | required | หน่วยนับ เช่น ชิ้น / กล่อง |
| `quantity` | Int | default 0, ≥ 0 | ยอดคงเหลือปัจจุบัน |
| `reorderPoint` | Int | default 0, ≥ 0 | จุดสั่งซื้อ — ต่ำกว่าหรือเท่านี้ถือว่า "ใกล้หมด" |
| `price` | Decimal | ≥ 0 | ราคาต่อหน่วย |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

### StockTransaction
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String / Int | PK | รหัสรายการ |
| `productId` | String / Int | FK → Product | สินค้าที่เกี่ยวข้อง |
| `type` | `TransactionType` | enum {IN, OUT} | ประเภทการเคลื่อนไหว |
| `quantity` | Int | > 0 | จำนวนที่รับเข้า/เบิกออก |
| `note` | String? | optional | หมายเหตุ (ผู้เบิก/แผนก/เหตุผล/เอกสารอ้างอิง) |
| `saleId` | String? | optional, FK → Sale | ระบุถ้ารายการนี้เกิดจากการขาย POS (checkout สร้าง OUT, void สร้าง IN ชดเชย) — `null` หากเป็น Stock In/Out ที่คีย์ด้วยมือ |
| `documentId` | String? | optional, FK → StockDocument (RESTRICT) | *(Phase 21)* เอกสารรับ/เบิก/ปรับที่ทำให้เกิดรายการนี้ (รวมรายการชดเชยตอนยกเลิกเอกสาร) |
| `orderItemId` | String? | optional, FK → MobileOrderItem (SetNull) | *(Phase 21b)* บรรทัดสินค้าบนโต๊ะที่ตัดสต็อกตอนส่ง (ยังไม่มีบิล) + รายการคืนตอนยกเลิกรายการ/โต๊ะ |
| `receiptRoundId` | String? | optional, FK → StockReceiptRound (RESTRICT) | *(Phase 21d)* รอบรับของใบรับ (มี `documentId` คู่กันเสมอ) รวมรายการชดเชยตอนยกเลิกรอบ |
| `createdAt` | DateTime | auto | เวลาบันทึกรายการ |

> **ที่มาของรายการ ledger (Phase 21)** — มี `documentId` = ตามประเภทเอกสาร · มี `saleId`/`orderItemId` = การขาย (รวมคืนจาก void/ยกเลิก) ·
> ไม่มีทั้งหมด = รายการก่อนมีเอกสาร (หน้ารับเข้า/เบิกจ่ายทีละรายการเดิม ปิดแล้ว) · ขยับยอดทุกทางใหม่ผ่าน `lib/stock-moves.ts` (`takeStock`/`putStock`) ที่เดียว

### StockDocument *(Phase 21 — หัวเอกสารคลัง)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `type` | `StockDocType` | enum {RECEIPT, ISSUE, ADJUST} | ใบรับ / ใบเบิก / ใบปรับยอด |
| `docNumber` | String | unique (storeId, docNumber) | `GR-000001` / `GI-000001` / `ADJ-000001` เดินแยกต่อร้าน+ประเภท ใต้ advisory lock 720_005 |
| `docDate` | Date | ≤ วันนี้ (เวลาไทย) | วันที่ของเอกสาร (บันทึกย้อนหลังได้ ห้ามอนาคต) |
| `status` | `StockDocStatus` | ใบเบิก/ปรับ {POSTED, VOIDED} · **ใบรับ (21d) {DRAFT, PARTIAL, RECEIVED, CLOSED, VOIDED}** | ใบเบิก/ปรับบันทึกแล้วมีผลทันที · ใบรับคำนวณจากยอดบรรทัดที่ `receiptStatusOf()` ที่เดียว: ค้าง > 0 = DRAFT (ยังไม่รับ) / PARTIAL · ค้าง 0 = RECEIVED หรือ CLOSED (มียอดยกเลิก) · ยกเลิก = สร้างรายการชดเชย ไม่ลบ |
| `supplierName` / `referenceNo` | String? | ใบรับ | ผู้ขาย + เลขอ้างอิง (ใบสั่งซื้อ) — เลขใบส่งของอยู่ที่แต่ละรอบรับ (21d) |
| `requesterName` | String? | **บังคับในใบเบิก** | ชื่อผู้เบิก (พิมพ์เอง ไม่ผูกบัญชีผู้ใช้) |
| `reason` | String? | **บังคับในใบปรับ** | เหตุผลการปรับยอด |
| `totalCost` | Decimal? | ใบรับ | มูลค่ารวมของ**จำนวนสั่ง**จากราคาทุนที่กรอก (null = ไม่ได้กรอกเลย) |
| `createdById` / `voidedById` / `voidedAt` / `voidReason` | | | ผู้บันทึก / ผู้ยกเลิก |

### StockDocumentLine *(Phase 21 — บรรทัดเอกสาร)*
| ฟิลด์ | ชนิด | คำอธิบาย |
|---|---|---|
| `lineNo` · `productId` (RESTRICT) | | สินค้าซ้ำในเอกสารเดียวไม่ได้ |
| `quantity` | Int | ใบรับ/เบิก: จำนวน > 0 · **ใบปรับ: ส่วนต่างมีเครื่องหมาย** (นับได้ − ในระบบ) |
| `unitCost` / `lineTotal` | Decimal? | ใบรับ: ราคาทุน (ไม่บังคับ) |
| `systemQty` / `countedQty` | Int? | ใบปรับ: ยอดในระบบ ณ ตอนบันทึก (อ่านใต้ `SELECT … FOR UPDATE`) และยอดที่นับได้ |
| `receivedQty` / `cancelledQty` / `cancelReason` | Int / Int / String? | *(21d)* ใบรับ: รับแล้วสะสมจากรอบที่ยังไม่ยกเลิก · ยอดค้างที่ยกเลิกไม่รับ · **ค้าง = quantity − receivedQty − cancelledQty** (CHECK ในฐาน `received + cancelled ≤ GREATEST(quantity, 0)`) · แก้ใต้ล็อกแถวหัวใบเท่านั้น |

### StockReceiptRound *(Phase 21d — รอบรับของใบรับ)*
| ฟิลด์ | ชนิด | คำอธิบาย |
|---|---|---|
| `documentId` · `roundNo` | | unique (documentId, roundNo) · เลขรอบคิดใต้ล็อกหัวใบ |
| `receivedDate` | Date | วันที่ได้รับของจริง (ห้ามอนาคต) |
| `referenceNo` / `note` | String? | เลขใบส่งของของรอบนั้น |
| `status` | `StockDocStatus` | POSTED / VOIDED · ยกเลิกรอบ = รายการชดเชย + ถอย `receivedQty` |
| `createdById` / `voidedById` / `voidedAt` / `voidReason` | | |

`StockReceiptRoundLine` (roundId · documentLineId RESTRICT · productId · quantity > 0) — เฉพาะบรรทัดที่รับจริงในรอบนั้น · บรรทัดของใบที่เคยมีรอบรับ (แม้ยกเลิกแล้ว) ลบ/เปลี่ยนสินค้าไม่ได้

### Sale
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `saleNumber` | String | **unique**, auto-gen | เลขที่บิล เช่น `INV-000001` (หา max +1 แบบเดียวกับ SKU auto-gen) |
| `status` | `SaleStatus` | default `COMPLETED` | สถานะบิล |
| `subtotal` | Decimal | ≥ 0 | Σ (quantity × unitPrice) ก่อนหักส่วนลด |
| `discount` | Decimal | default 0, `0 ≤ discount ≤ subtotal` | ส่วนลดท้ายบิล (หน่วยบาท) |
| `total` | Decimal | = subtotal − discount | ยอดสุทธิที่ต้องชำระ |
| `paymentMethod` | `PaymentMethod` | required | วิธีชำระเงิน |
| `amountReceived` | Decimal | CASH: ≥ total / อื่นๆ: = total | เงินที่รับจริงจากลูกค้า |
| `changeDue` | Decimal | default 0, = amountReceived − total | เงินทอน |
| `note` | String? | optional | หมายเหตุ |
| `channel` | `SaleChannel` | default `RETAIL_POS` | `RETAIL_POS` (เดิม, ขายหน้าร้าน) / `MOBILE_ORDER` (ใหม่, ปิดบิลจากโต๊ะลูกค้า — ดู [MJD Mobile Order](#mjd-mobile-order-กติกาธุรกิจ)) |
| `tableSessionId` | String? | optional, FK → TableSession | ไม่ null เฉพาะบิลที่มาจาก MJD Mobile Order |
| `cashierId` | String | FK → User (Better Auth) | พนักงานที่ขาย (session user ตอน checkout) — บิล `MOBILE_ORDER` ที่ปิดผ่าน PromptPay webhook ใช้ผู้ใช้ระบบ (system user) แทน |
| `voidedAt` | DateTime? | optional | เวลาที่ยกเลิกบิล (ถ้ามี) |
| `voidedById` | String? | optional, FK → User | ผู้ยกเลิกบิล |
| `voidReason` | String? | optional | เหตุผลยกเลิก |
| `createdAt` | DateTime | auto | เวลาขาย |

### SaleItem
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสรายการ |
| `saleId` | String | FK → Sale | บิลที่รายการนี้สังกัด |
| `productId` | String | FK → Product | สินค้าที่ขาย |
| `kind` | enum `SaleLineKind` | PRODUCT / FOOD / SERVICE, **snapshot, ไม่มี default** | ประเภทบรรทัด ณ เวลาขาย (20e) — แยกรายงาน อาหาร / นวดสปา / สินค้าหน้าร้าน · ทุกทางออกบิล (POS · ปิดบิลโต๊ะ/ห้อง · กลับบ้าน) ต้องระบุเอง · ลบเมนู/เปลี่ยนชนิดทีหลังแล้วรายงานย้อนหลังไม่เพี้ยน |
| `quantity` | Int | > 0 | จำนวนที่ขาย |
| `unitPrice` | Decimal | ≥ 0, snapshot | ราคาต่อหน่วย ณ เวลาขาย (**ไม่อิงราคาปัจจุบันของ Product ย้อนหลัง** — กันปัญหาแก้ราคาสินค้าทีหลังแล้วบิลเก่าเพี้ยน) |
| `subtotal` | Decimal | = quantity × unitPrice | ยอดรวมรายการ |

### CashierClosing
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `cashierId` | String | FK → User | แคชเชียร์ที่ปิดยอด |
| `closingDate` | DateTime | date-only | วันที่ปิดยอด · **unique ร่วมกับ `(storeId, cashierId, roundNo)`** (ปิดหลายรอบต่อวัน 2026-09-29) |
| `roundNo` | Int | ≥ 1, default 1 | รอบที่เท่าไรของวันนั้น — รอบใหม่นับเฉพาะบิลที่ยังไม่ถูกปิด (`Sale.closingId` null) |
| `totalSales` | Decimal | ≥ 0 | Σ `total` ของ `Sale` (COMPLETED) ที่ถูกผูกกับรอบนี้ (`Sale.closingId = id`) |
| `totalCash` | Decimal | ≥ 0 | Σ `total` เฉพาะ `paymentMethod = CASH` |
| `totalTransfer` | Decimal | ≥ 0 | Σ `total` เฉพาะ `paymentMethod = TRANSFER` |
| `totalQR` | Decimal | ≥ 0 | Σ `total` เฉพาะ `paymentMethod = QR` |
| `totalPromptPay` | Decimal | ≥ 0 (20g) | Σ `total` เฉพาะ `paymentMethod = PROMPTPAY` — แยกจากบัตรเพื่อเทียบยอดเข้าบัญชีธนาคาร |
| `totalCard` | Decimal | ≥ 0 | Σ `total` เฉพาะ `paymentMethod = CARD` (ก่อน 20g รวมพร้อมเพย์ไว้ด้วย — migration แยกให้แล้ว) |
| `countedTransfer` / `countedQR` / `countedPromptPay` / `countedCard` | Decimal? | ≥ 0, **ไม่บังคับ** (20g) | ยอดจริงที่แคชเชียร์ตรวจจากแอปธนาคาร/สลิป EDC · null = ไม่ได้ตรวจ · ส่วนต่างคำนวณตอนแสดง ไม่เก็บ |
| `billCount` | Int | ≥ 0 | จำนวนบิล COMPLETED ของวันนั้น |
| `voidedCount` | Int | ≥ 0 | จำนวนบิลที่ถูก void ในวันนั้น |
| `countedCash` | Decimal | ≥ 0 | เงินสดที่แคชเชียร์นับได้จริงตอนปิดยอด |
| `difference` | Decimal | = countedCash − totalCash | ส่วนต่างเงินสด (ขาด/เกิน) |
| `note` | String? | optional | หมายเหตุ (เช่น เหตุผลที่เงินขาด/เกิน) |
| `closedAt` | DateTime | auto | เวลาที่กดปิดยอด |
| `reopenedAt` / `reopenedById` / `reopenReason` | DateTime? / FK → User? / String? | CHECK: `reopenedAt` กับ `reopenReason` null พร้อมกัน (2026-09-30) | รอบนี้ถูกเปิดใหม่แล้ว — บิลถูกถอดกลับเป็นยังไม่ปิดรอบ · แถวคงไว้เป็นประวัติ ไม่นับในสรุปใด ๆ |

### MJD Mobile Order — Data Model

> เอนทิตีตั้งแต่ `Table` ถึง `MemberPointTransaction` ด้านล่างนี้ทั้งหมด รองรับระบบสั่งอาหารผ่าน QR Code
> สำหรับร้านอาหาร (channel ที่สอง คู่ขนานกับ POS หน้าร้าน) — ดูกติกาธุรกิจที่เกี่ยวข้องใน
> [§3 MJD Mobile Order — กติกาธุรกิจ](#mjd-mobile-order-กติกาธุรกิจ) และฟีเจอร์ F11–F22 ใน §5

#### Table
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `code` | String | **unique**, required | หมายเลข/ชื่อโต๊ะที่พนักงานเห็น เช่น `01`, `A3` |
| `status` | `TableStatus` | default `EMPTY` | สถานะที่ใช้แสดงบนผังโต๊ะ — denormalized field อัปเดตใน transaction เดียวกับเหตุการณ์เสมอ (เปิดโต๊ะ/สั่งของ/เช็กบิล/ปิดบิล/รวมโต๊ะ) เหมือน `Product.quantity` ที่อัปเดตคู่กับ `StockTransaction` — ไม่คำนวณสดจาก join ทุกครั้งเพื่อความเร็วของหน้าผังโต๊ะ |
| `primaryTableId` | String? | optional, self-FK → Table | ถ้าไม่ null แปลว่าโต๊ะนี้ถูก "รวม" เข้ากับโต๊ะหลัก — บิลทั้งหมดวิ่งไปที่ `primaryTableId` แทน |
| `kind` | enum `TABLE | ROOM` | default TABLE | (Phase 20) ห้องนวด = จองล่วงหน้าได้ (20b) · ผังโต๊ะแยกกลุ่ม · ร้านนวดมีทั้งสองแบบร่วมกัน |
| `stationId` | String? | optional, FK → KitchenStation (SetNull) | (Phase 20) ประเภทห้อง (ห้องนวดเท้า/ห้องนวดไทย) — ตารางเดียวกับประเภทบริการของโปรแกรม เพื่อให้ "ห้องต้องตรงกับรายการนวด" เช็คได้ |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

#### TableSession
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `tableId` | String | FK → Table | โต๊ะหลักที่ session นี้เปิดอยู่ (โต๊ะที่ถูกรวมทุกโต๊ะชี้มาที่ session เดียวกันนี้ผ่านโต๊ะหลัก) |
| `qrCodeId` | String? | optional, FK → QRCode | QR ที่ใช้เปิดโต๊ะ (`null` ถ้าพนักงานเปิดเอง) |
| `openedAt` | DateTime | auto, **required** | เวลาที่ลูกค้านั่งโต๊ะ/เปิด session — ใช้แสดงทั้ง **"เวลาที่เปิดโต๊ะ"** และคำนวณ **"เปิดมาแล้วกี่นาที"** แบบ derived ณ เวลา render ทั้งในหน้าผังโต๊ะ (F11) และหน้าการแจ้งเตือน (F12) — ไม่มีฟิลด์ duration แยกต่างหาก |
| `status` | `TableSessionStatus` | default `OPEN` | `OPEN` / `AWAITING_BILL` / `CLOSED` / `CANCELLED` |
| `closedAt` | DateTime? | optional | เวลาปิดบิล (ชำระสำเร็จ) หรือยกเลิกโต๊ะ |
| `closedById` | String? | optional, FK → User | พนักงานที่ปิด/ยกเลิก (`null` ถ้าปิดอัตโนมัติจาก webhook) |
| `cancelReason` | String? | optional | เหตุผลถ้า "ยกเลิกโต๊ะ" ทั้งชุด (คนละกลไกกับ Void บิลใน F6 ซึ่งเกิดหลังจ่ายเงินแล้วเท่านั้น) |
| `customerLabel` | String? | optional (2026-09-23) | ชื่อลูกค้าของบิล — **ห้องสปา (`Table.kind = ROOM`) เปิดได้หลาย session พร้อมกัน 1 ใบต่อลูกค้า** · โต๊ะอาหารยังมี session เปิดได้ครั้งละ 1 เหมือนเดิม |
| `saleId` | String? | optional, FK → Sale | ผูกกับบิลที่สร้างตอนปิด session (ชำระสำเร็จ) |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

#### MenuItem
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `name` | String | required | ชื่อเมนู |
| `description` | String? | optional | คำอธิบาย |
| `price` | Decimal | ≥ 0 | ราคาตั้งต้น (ก่อนบวก modifier) |
| `imageUrl` | String? | optional | รูปเมนู |
| `isActive` | Boolean | default true | ปิดเมนูชั่วคราวได้โดยไม่ลบ |
| `isFeatured` | Boolean | default false | ปักหมุดเป็นเมนูแนะนำ — **สูงสุด 6 รายการที่ `isFeatured=true` พร้อมกัน** (validation ปฏิเสธรายการที่ 7) |
| `featuredSortOrder` | Int? | optional | ลำดับการแสดงในกลุ่มเมนูแนะนำ |
| `stationId` | String? | optional, FK → KitchenStation (SetNull) | ประเภทครัวที่รับผิดชอบเมนูนี้ (Phase 19) — null = ไม่ระบุ · ลบ station แล้วเมนูกลับเป็น null |
| `itemType` | enum `FOOD | SERVICE` | default FOOD | (Phase 20) SERVICE = โปรแกรมนวด — ไม่เข้าครัว/KDS · ต้องมีพนักงานนวดตอนขายจากจอพนักงาน |
| `durationMinutes` | Int? | บังคับเมื่อ SERVICE (5–600) | (Phase 20) ระยะเวลาบริการ — ใช้คำนวณช่วงจอง/เวลาห้องไม่ว่าง (20b) |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

#### ModifierGroup
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `menuItemId` | String | FK → MenuItem | เมนูที่กลุ่มนี้สังกัด |
| `name` | String | required | เช่น "ระดับความเผ็ด", "ท็อปปิ้งเพิ่ม" |
| `selectionType` | `ModifierSelectionType` | enum {SINGLE, MULTIPLE} | radio หรือ checkbox |
| `required` | Boolean | default false | ต้องเลือกอย่างน้อย 1 ก่อนเพิ่มลงตะกร้าหรือไม่ |

#### ModifierOption
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `modifierGroupId` | String | FK → ModifierGroup | — |
| `name` | String | required | เช่น "เผ็ดน้อย", "ไข่ดาว" |
| `priceDelta` | Decimal | default 0, ≥ 0 | ราคาบวกเพิ่ม |

#### Therapist *(Phase 20 — พนักงานนวด)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `storeId` | String | FK → Store (Cascade) | ของร้าน |
| `code` | String | required, unique ต่อร้าน, ≤ 12 | รหัสที่ลูกค้า/พนักงานเรียก เช่น "001" (เก็บเป็นตัวพิมพ์ใหญ่) |
| `name` / `nickname` | String / String? | — | ชื่อจริง / ชื่อเล่น (ป้ายที่แสดง = `code + nickname ?? name`) |
| `phone` / `gender` / `startedAt` / `note` / `imageUrl` | optional | — | ประวัติ · รูปเก็บที่ `StoreAsset` เดิม |
| `isActive` | Boolean | default true | ปิดใช้งาน = ไม่ขึ้นให้เลือกบนจอขาย/มอบหมาย · **ลบได้เฉพาะคนที่ไม่มีชื่อในบิล/ออร์เดอร์** (`SaleItem.therapistId` RESTRICT) |
| `userId` | String? | optional | ผูกบัญชีล็อกอินทีหลังได้ (ยังไม่ใช้) |
| `skills` | KitchenStation[] | m:n `_TherapistSkills` | ทักษะ = ประเภทบริการที่ทำได้ — จอขายกรองเฉพาะคนที่ตรงกับ `MenuItem.stationId` ของโปรแกรม (โปรแกรมไม่ระบุประเภท = ทุกคน) |
> **ไม่ผูกกับบัญชีผู้ใช้** — พนักงานนวดไม่ต้องล็อกอิน · ทักษะ/ห้อง/โปรแกรม ใช้ตาราง `KitchenStation` (Phase 19) ตัวเดียวกันเป็น "ประเภทบริการ" ·
> `MobileOrderItem.therapistId` (SetNull) = พนักงานของบรรทัดบริการ (ลูกค้าสั่งเองผ่าน QR เป็น null จนพนักงาน "มอบหมาย") ·
> `SaleItem.therapistId` (RESTRICT) = snapshot ลงบิลไว้ทำรายงาน/ค่ามือต่อคน (20c)

#### TherapistShift *(Phase 20b — กะทำงานของพนักงานนวด)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `storeId` | String | FK → Store (Cascade) | ของร้าน |
| `therapistId` | String | FK → Therapist (Cascade) | — |
| `workDate` | DateTime | `@db.Date`, unique ร่วมกับ `therapistId` | วันทำงานตามวันทางธุรกิจ (เวลาไทย) |
| `startMinute` / `endMinute` | Int | นาทีนับจากเที่ยงคืน (08:30 = 510) | เก็บเป็นนาทีเพื่อเทียบช่วงได้โดยไม่ยุ่งกับ timezone |
| `isOff` | Boolean | default false | วันหยุดของคนนี้ — จองคิวให้ไม่ได้ |
| `note` | String? | optional | — |
> เก็บ **รายวัน** ไม่ใช่รูปแบบประจำสัปดาห์ (ร้านนวดสลับกะ/ลาหยุดบ่อยจนรูปแบบประจำไม่เคยตรง) — ปุ่ม "คัดลอกไปทั้งสัปดาห์"
> เขียนแถวรายวันให้ครบจริง ๆ ตารางที่เห็นบนจอจึงตรงกับฐานเป๊ะ ๆ · **ไม่มีแถว = "ยังไม่ตั้งกะ" = จองคิว/เช็กอินไม่ได้** (เปลี่ยน 2026-09-24 · 20e — เดิมจองได้ · ขายหน้าร้าน/มอบหมาย walk-in ยังไม่ต้องมีกะ) · กระดานขึ้นว่ายังไม่ตั้งกะ
> ต่างจาก `isOff` ที่แปลว่าหยุดจริง

#### Booking *(Phase 20b — การจองล่วงหน้า)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `storeId` | String | FK → Store (Cascade) | ของร้าน |
| `customerName` / `customerPhone` | String / String? | ชื่อบังคับ | ลูกค้าไม่ต้องเป็นสมาชิก |
| `menuItemId` | String | FK → MenuItem (Restrict) | โปรแกรมนวด (`itemType = SERVICE`) |
| `durationMinutes` | Int | required | **snapshot ณ ตอนจอง** — แก้เวลาโปรแกรมในเมนูภายหลังต้องไม่ทำให้คิวที่จองไว้เลื่อน |
| `therapistId` | String | FK → Therapist (Restrict) | **บังคับตั้งแต่ตอนจอง** (ลูกค้ามักขอชื่อคนเดิม) |
| `tableId` | String? | FK → Table (SetNull) | ห้องนวด — เลือกทีหลังตอนเช็กอินได้ |
| `startAt` / `endAt` | DateTime | `endAt = startAt + durationMinutes` | เก็บ `endAt` ซ้ำเพื่อให้ query ช่วงทับซ้อนใช้ index เดียว |
| `status` | enum `BookingStatus` | default BOOKED | BOOKED → CHECKED_IN → IN_SERVICE → DONE · CANCELLED / NO_SHOW |
| `tableSessionId` | String? | FK → TableSession (SetNull) | session ที่เกิดตอนเช็กอิน |
| `checkedInAt` / `cancelledAt` / `cancelReason` / `note` / `createdById` | optional | — | ประวัติการทำรายการ |
> **ไม่ใช่บิล** — เป็นการกันเวลาของพนักงาน (และห้อง ถ้าเลือกไว้) เท่านั้น เงินเกิดตอนเช็กอิน ซึ่งเปิด `TableSession` + `MobileOrder`
> ด้วยเส้นทางเดิมแล้วปิดบิลที่หน้าเดิมทุกประการ (กติกาข้อ 8) · **กันคิวชนกันด้วย advisory lock ต่อพนักงาน (720_003) และต่อห้อง (720_004)**
> ใน `lib/booking.ts` ไม่ใช่ EXCLUDE constraint (Prisma ไม่รู้จัก จะ drift ทุก migrate diff) · สถานะ CANCELLED/NO_SHOW/DONE คืนช่วงเวลาให้จองใหม่ได้ทันที

#### KitchenStation *(Phase 19 — ประเภทครัว / สถานีปรุง)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `storeId` | String | FK → Store (Cascade) | ของร้าน · unique ร่วมกับ `name` |
| `name` | String | required, ≤ 40 | เช่น "ของทอด", "ของผัด", "ต้ม/นึ่ง", "บาร์น้ำ", "ของหวาน", "ผลไม้" |
| `sortOrder` | Int | default 0 | ลำดับแท็บบน KDS และหัวกลุ่มบนทิกเก็ต (`lib/ticket-lines.ts` ที่เดียว) |
> เป็นเรื่องหลังครัวล้วน ลูกค้าไม่เห็น · เมนู 1 รายการอยู่ได้ครัวเดียว (`MenuItem.stationId`) · **ไม่ snapshot ลง MobileOrderItem**
> เพราะเป็นเรื่องจัดคิวไม่ใช่เงิน — KDS/ทิกเก็ตอ่านผ่านเมนู ณ เวลาอ่าน (เปลี่ยน station ของเมนูแล้วออร์เดอร์ค้างย้ายแท็บตาม)

#### MobileOrder
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `tableSessionId` | String | FK → TableSession | session ที่ออร์เดอร์นี้สังกัด (1 session มีได้หลาย MobileOrder จากปุ่ม "สั่งเพิ่ม") |
| `orderNumber` | Int | auto-gen ต่อ session (1, 2, 3, …) | เลขรอบสั่งภายใน session เดียวกัน — ใช้แยกทิกเก็ตครัว |
| `submittedAt` | DateTime | auto | เวลาที่ลูกค้ากด "ยืนยันออร์เดอร์" |
| `printedAt` | DateTime? | optional | เวลาที่พิมพ์ทิกเก็ตครัวสำเร็จ (`null` = ยังพิมพ์ไม่สำเร็จ/รอ retry) |
| `createdAt` | DateTime | auto | เวลาสร้าง |

#### MobileOrderItem
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `mobileOrderId` | String | FK → MobileOrder | — |
| `menuItemId` | String | FK → MenuItem | — |
| `quantity` | Int | > 0 | — |
| `unitPrice` | Decimal | ≥ 0, snapshot | ราคาต่อหน่วยรวม modifier ณ เวลาสั่ง (**snapshot** — เหมือน `SaleItem.unitPrice` เดิม กันปัญหาแก้ราคาเมนูย้อนหลัง) |
| `selectedOptionsSnapshot` | Json | snapshot | รายการ modifier ที่เลือก ณ เวลาสั่ง `[{groupName, optionName, priceDelta}]` — snapshot ด้วยเหตุผลเดียวกับ `unitPrice` |
| `note` | String? | optional | โน้ตถึงครัว (free text ต่อรายการ) |
| `status` | `OrderItemStatus` | default `AWAITING_KITCHEN` | `AWAITING_KITCHEN` (รอครัวรับ) → `COOKING` (กำลังปรุง) → `READY` (พร้อมเสิร์ฟ) → `SERVED` (เสิร์ฟแล้ว) หรือ `CANCELLED` |
| `cancelledAt` | DateTime? | optional | เวลาที่ยกเลิกรายการนี้ |
| `cancelledById` | String? | optional, FK → User | พนักงานที่ยกเลิก |
| `cancelReason` | String? | optional | **อนุญาตให้ยกเลิกรายการเฉพาะตอน `status = AWAITING_KITCHEN` เท่านั้น** — บังคับด้วย conditional update ฝั่ง server (ดู §3) |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

#### QRCode
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `tableId` | String | FK → Table | — |
| `type` | `QRCodeType` | enum {STATIC, DYNAMIC} | Static = แปะถาวรที่โต๊ะ, Dynamic = พนักงานพิมพ์ใหม่ทุกรอบลูกค้า |
| `token` | String | **unique**, required | ค่าสุ่มที่ฝังใน URL ลูกค้า (`/order/[token]`) — ไม่ใช่ `tableId` ตรง ๆ กันเดา URL |
| `status` | `QRCodeStatus` | default `ACTIVE` | `ACTIVE` / `INVALIDATED` |
| `invalidatedAt` | DateTime? | optional | เวลาที่ถูกยกเลิกใช้งาน |
| `issuedAt` | DateTime | auto | เวลาสร้าง/พิมพ์ QR นี้ |
| `createdAt` | DateTime | auto | เวลาสร้าง record |

#### Notification
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `tableSessionId` | String | FK → TableSession | ใช้ join ไปหา `TableSession.openedAt` เพื่อแสดง**เวลาที่เปิดโต๊ะ**และ**เปิดโต๊ะมาแล้วกี่นาที**บนหน้าการแจ้งเตือน (F12) — ไม่เก็บซ้ำเป็นฟิลด์ใหม่ |
| `type` | `NotificationType` | enum {CALL_STAFF, CHECK_BILL} | — |
| `reason` | String? | optional | ข้อความ preset chip หรือ free text (เฉพาะ CALL_STAFF) |
| `status` | `NotificationStatus` | default `PENDING` | `PENDING` (แถบด่วน-ยังไม่รับทราบ) / `ACKNOWLEDGED` |
| `acknowledgedAt` | DateTime? | optional | — |
| `acknowledgedById` | String? | optional, FK → User | — |
| `createdAt` | DateTime | auto | ใช้คำนวณเวลาสัมพัทธ์ของการแจ้งเตือนเอง (เช่น "8 นาทีที่แล้ว") — **คนละอันกับเวลาเปิดโต๊ะ** |

#### LineNotificationLog
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `tableSessionId` | String | FK → TableSession | — |
| `type` | `LineNotificationType` | enum {ORDER_CONFIRMED, FOOD_READY, PAYMENT_SUCCESS} | — |
| `lineUserId` | String? | optional | LINE user id ปลายทาง (`null` ถ้าลูกค้าไม่ได้ผูก LINE) |
| `sentAt` | DateTime | auto | — |
| `success` | Boolean | required | ส่งไม่สำเร็จไม่กระทบ transaction หลัก (ดู §3) |
| `errorMessage` | String? | optional | สำหรับ debug เวลาส่งไม่สำเร็จ |

#### StoreSettings *(singleton — มีแถวเดียวในระบบ, `id` คงที่)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK, fixed = `"default"` | บังคับให้มี 1 แถวเท่านั้น |
| `storeName` | String | required | ชื่อร้านที่แสดงหน้าลูกค้า |
| `logoUrl` | String? | optional | โลโก้ร้าน |
| `coverImageUrl` | String? | optional | รูปปกหน้าเมนู |
| `themeColor` | String | required | สีธีมหลัก |
| `hasKDS` | Boolean | default false | สลับเส้นทางสถานะครัว (มี KDS vs manual, ดู §3) — **ห้ามเปลี่ยนขณะมี `TableSession.status = OPEN` อยู่อย่างน้อย 1 โต๊ะ** |
| `serviceChargePercent` | Decimal | default 0 | ค่าบริการ % ที่บวกตอนปิดบิล |
| `crmEnabled` | Boolean | default false | เปิด/ปิดฟีเจอร์สมัครสมาชิก |
| `kitchenAlertSound` | Boolean | default true | (Phase 19) เสียงเตือนบน KDS เมื่อมีออร์เดอร์ใหม่ (ข้อความเตือนขึ้นเสมอ) |
| `kitchenAutoPrint` | Boolean | default false | (Phase 19) เปิดกล่องพิมพ์ทิกเก็ต PDF อัตโนมัติบน KDS เมื่อออร์เดอร์เข้า — ไม่เกี่ยวกับ ESC/POS ผ่าน env |
| `spaEnabled` | Boolean | default false | (Phase 20) ตัวเลือกร้านนวด — เปิดแล้ว "เพิ่ม" พนักงานนวด/โปรแกรมนวด/ห้องนวด/จอง ของเดิมยังอยู่ครบ ใช้ร่วมกันได้ |
| `bookingBufferMinutes` | Int | default 10 | (Phase 20b) ช่วงพักระหว่างคิวของพนักงาน/ห้องเดียวกัน (นาที) — 0 = จองต่อกันติดได้ · ใช้ทั้งตอนตรวจคิวชนและตอนเสนอช่วงว่างในฟอร์ม |
| `updatedAt` | DateTime | auto | — |
| `updatedById` | String? | optional, FK → User | — |

#### Member *(CRM MVP)*
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `phone` | String | **unique**, required | ใช้แทนบัญชี (สมัครด้วยเบอร์อย่างเดียว — เบอร์ซ้ำ = login เข้าบัญชีเดิม) |
| `pointBalance` | Int | default 0, ≥ 0 | denormalized — อัปเดตคู่กับ `MemberPointTransaction` ใน `prisma.$transaction` เดียวกันเสมอ (เหมือน `Product.quantity`) |
| `lineUserId` | String? | optional | ผูกกับ LINE ถ้ามี |
| `createdAt` | DateTime | auto | — |

#### MemberPointTransaction
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `memberId` | String | FK → Member | — |
| `saleId` | String | FK → Sale | บิลที่ทำให้ได้แต้ม |
| `points` | Int | > 0 | v1 มีแค่ "ได้แต้ม" (earn) — **การใช้แต้มแลก (redemption) อยู่นอกขอบเขต v1** ดู [§7](#7-out-of-scope-v1) |
| `createdAt` | DateTime | auto | — |

### Role
> ⛔ **นอกขอบเขต v1** — พิมพ์เขียวสำหรับเฟสถัดไป (ดู [§7 Out of Scope](#7-out-of-scope-v1))
> ครอบคลุมตั้งแต่ `Role` จนถึง `Better Auth — ส่วนขยาย User` ด้านล่างนี้ — ยังไม่สร้างตารางเหล่านี้ใน v1

| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `name` | String | **unique**, required | ชื่อบทบาท เช่น ผู้ดูแลระบบ, ผู้จัดการร้าน, แคชเชียร์ |
| `description` | String? | optional | คำอธิบายบทบาท |
| `isSystem` | Boolean | default false | บทบาทของระบบ (เช่น "ผู้ดูแลระบบ") — แก้ชื่อ/ลบไม่ได้ |
| `createdAt` | DateTime | auto | เวลาสร้าง |
| `updatedAt` | DateTime | auto | เวลาแก้ไขล่าสุด |

### RolePermission
| ฟิลด์ | ชนิด | เงื่อนไข | คำอธิบาย |
|---|---|---|---|
| `id` | String | PK | รหัสภายในระบบ |
| `roleId` | String | FK → Role | บทบาทที่สิทธิ์นี้สังกัด |
| `resource` | `ResourceKey` | required | หน้า/โมดูลที่กำหนดสิทธิ์ (เช่น PRODUCTS, POS, USERS) |
| `actions` | `PermissionAction[]` | subset of {VIEW,ADD,EDIT,DELETE} | ชุดสิทธิ์ที่มีต่อ resource นี้ — `[VIEW,ADD,EDIT,DELETE]` = "Full", `[VIEW]` = "Readonly", `[]` = ไม่มีสิทธิ์ (ซ่อนเมนู) |
| **unique** | | `(roleId, resource)` | 1 resource มีได้แค่ 1 แถวต่อ role |

### Better Auth — ส่วนขยาย User
- เพิ่มฟิลด์ `roleId String?` ให้ตาราง `user` ของ Better Auth ผ่าน `additionalFields` (server config) แล้ว sync
  เข้า Prisma schema ด้วย `npx @better-auth/cli generate` — FK ไปยัง `Role`, nullable (ผู้ใช้ใหม่ยังไม่มี role)

### Enum
```prisma
enum TransactionType {
  IN
  OUT
}

enum PaymentMethod {
  CASH
  TRANSFER
  QR         // เดิม — คีย์ยอดด้วยมือ ไม่มีการยืนยันจริง (retail POS)
  PROMPTPAY  // ใหม่ — MJD Mobile Order เท่านั้น, ยืนยันผ่าน bank webhook อัตโนมัติ
  CARD       // ใหม่ — MJD Mobile Order เท่านั้น, EDC ที่เคาน์เตอร์ พนักงานกดยืนยันด้วยมือ (ไม่ใช่ payment gateway ในแอป)
}

enum SaleStatus {
  COMPLETED
  VOIDED
}

enum SaleChannel {
  RETAIL_POS
  MOBILE_ORDER
}

enum TableStatus {
  EMPTY
  OPEN_NO_ORDER
  ORDERED
  AWAITING_BILL
  OCCUPIED_MERGED   // โต๊ะที่ถูกรวมเข้ากับโต๊ะหลัก — สั่งของเองไม่ได้อีกต่อไป
}

enum TableSessionStatus {
  OPEN
  AWAITING_BILL
  CLOSED
  CANCELLED
}

enum OrderItemStatus {
  AWAITING_KITCHEN
  COOKING
  READY
  SERVED
  CANCELLED
}

enum QRCodeType {
  STATIC
  DYNAMIC
}

enum QRCodeStatus {
  ACTIVE
  INVALIDATED
}

enum NotificationType {
  CALL_STAFF
  CHECK_BILL
}

enum NotificationStatus {
  PENDING
  ACKNOWLEDGED
}

enum LineNotificationType {
  ORDER_CONFIRMED
  FOOD_READY
  PAYMENT_SUCCESS
}

enum ModifierSelectionType {
  SINGLE
  MULTIPLE
}

// ⛔ enum ต่อไปนี้อยู่นอกขอบเขต v1 — พิมพ์เขียวสำหรับเฟสถัดไป (ดู §7 Out of Scope)
enum PermissionAction {
  VIEW
  ADD
  EDIT
  DELETE
}

// ⛔ นอกขอบเขต v1
enum ResourceKey {
  DASHBOARD
  PRODUCTS
  CATEGORIES
  STOCK_IN
  STOCK_OUT
  POS
  POS_HISTORY
  POS_CLOSING
  REPORTS
  USERS
}
```

### ความสัมพันธ์ & กติกา
- `Category 1 — * Product` (หมวดหมู่หนึ่งมีสินค้าได้หลายรายการ) — **ลบหมวดหมู่ไม่ได้ถ้ายังมีสินค้าผูกอยู่**
- `Product 1 — * StockTransaction` (สินค้าหนึ่งมีได้หลายรายการเคลื่อนไหว)
- `Product 1 — * SaleItem`, `Sale 1 — * SaleItem`, `Sale 1 — * StockTransaction` (ผ่าน `saleId`)
- `User 1 — * CashierClosing` (แคชเชียร์หนึ่งคนปิดยอดได้วันละ 1 ครั้ง — unique `(cashierId, closingDate)`)
- ⛔ *(นอกขอบเขต v1)* `Role 1 — * RolePermission` (บทบาทหนึ่งมีสิทธิ์ได้หลาย resource แต่ resource ละไม่เกิน 1 แถว)
- ⛔ *(นอกขอบเขต v1)* `Role 1 — * User` (ผู้ใช้หนึ่งคนมีได้ 1 บทบาท ผ่าน `User.roleId`) — **ลบ Role ไม่ได้ถ้ายังมีผู้ใช้ผูกอยู่**
- ทุกครั้งที่บันทึก `StockTransaction`:
  - `type = IN`  → `product.quantity += quantity`
  - `type = OUT` → `product.quantity -= quantity` **โดยต้อง `quantity ≤ product.quantity`**
- การเขียน `StockTransaction` + อัปเดต `Product.quantity` ต้องอยู่ใน `prisma.$transaction` เดียวกัน (atomic)
  — กติกานี้ใช้ทั้งกับ Stock In/Out ที่คีย์ด้วยมือ และกับ POS checkout/void
- `StockTransaction` เป็น ledger ที่ไม่ลบ/แก้ย้อนหลัง — ใช้เป็นประวัติการเคลื่อนไหว การ void บิลขาย
  **ไม่ลบ/แก้ transaction OUT เดิม** แต่สร้าง transaction IN ใหม่มาชดเชยเสมอ
- `Table 1 — * QRCode` (โต๊ะหนึ่งมีได้หลาย QR ตลอดอายุการใช้งาน แต่**ใช้งานพร้อมกันได้แค่ 1 ใบต่อโต๊ะ** — สร้างใบใหม่
  ต้อง invalidate ใบเก่าก่อนถ้าเป็น DYNAMIC)
- `Table 1 — * Table` ผ่าน `primaryTableId` (self-relation, ใช้ทำ "รวมโต๊ะ") — โต๊ะรองมี `primaryTableId` ชี้โต๊ะหลัก,
  `status = OCCUPIED_MERGED`, **สั่งของ/เปิด session เองไม่ได้จนกว่าจะถูก unmerge**
- `Table 1 — * TableSession`, `TableSession 1 — * MobileOrder`, `MobileOrder 1 — * MobileOrderItem`
- `TableSession 1 — 0..1 Sale` (ปิดบิลสำเร็จแล้วจึงมี — ก่อนหน้านั้นยอดคำนวณสดจาก `MobileOrderItem` ที่ยังไม่ถูกยกเลิก)
- `TableSession 1 — * Notification` — หน้า UI join กลับไปหา `openedAt` เสมอเพื่อแสดงเวลาเปิดโต๊ะ/ระยะเวลาเปิดโต๊ะ
- `MenuItem 1 — * ModifierGroup`, `ModifierGroup 1 — * ModifierOption`
- `Member 1 — * MemberPointTransaction`, `Sale 1 — 0..1 MemberPointTransaction`
- ทุกครั้งที่เปลี่ยน `OrderItemStatus` จาก `AWAITING_KITCHEN` เป็นอย่างอื่น (`COOKING`/`SERVED`/`CANCELLED`) ต้องเช็ค
  ใน `prisma.$transaction` ว่า**สถานะปัจจุบันยังเป็น `AWAITING_KITCHEN` จริง**ก่อนเขียนทับ (conditional update ไม่ใช่
  blind overwrite) — ป้องกัน race ระหว่างครัวกดเริ่มทำกับพนักงานกดยกเลิกพร้อมกัน
- ทุกครั้งที่บันทึก `MemberPointTransaction`: `member.pointBalance += points` อยู่ใน `prisma.$transaction` เดียวกัน
  เสมอ (เหมือนกติกา `StockTransaction` เดิม)

---

## 3. กติกาธุรกิจ POS โดยละเอียด (Business Rules)

### Checkout (สร้างบิลขาย)
ทำใน `prisma.$transaction` เดียวกันทั้งหมด (เหมือน pattern Stock Out เดิม):

1. ตรวจทุกบรรทัดในตะกร้าว่า `quantity ≤ product.quantity` (reuse ตรรกะกันเบิกเกินจาก F3) — ถ้าบรรทัดใดไม่ผ่าน
   **ปฏิเสธทั้งบิล ไม่ตัดสต็อกบางส่วน**
2. สร้าง `Sale` (คำนวณ `subtotal`, `total`, `changeDue`) + `SaleItem[]` (snapshot `unitPrice` ปัจจุบันของสินค้า)
3. สร้าง `StockTransaction(type=OUT, saleId=sale.id, quantity, note="ขายหน้าร้าน <saleNumber>")` ต่อบรรทัด
4. ลด `product.quantity` ของแต่ละสินค้าตามจำนวนที่ขาย

ถ้าขั้นตอนใดล้มเหลว ทั้ง transaction ต้อง rollback ทั้งหมด (atomic เหมือน F2/F3 เดิม)

### การคำนวณเงินทอน
- `paymentMethod = CASH`: บังคับกรอก `amountReceived ≥ total`, ระบบคำนวณ `changeDue = amountReceived - total`
  แบบ real-time บนหน้าจอ
- `paymentMethod = TRANSFER | QR`: `amountReceived = total` เสมอ, `changeDue = 0` (ไม่มีการรับเงินสดเกิน)

### Void บิล (ยกเลิกบิล — เฉพาะวันเดียวกัน)
- อนุญาตเฉพาะบิลที่ `createdAt` อยู่ในวันปฏิทินเดียวกับเวลาที่กด void (เทียบ server time)
- ทำใน `prisma.$transaction` เดียวกัน:
  1. ตรวจ `status = COMPLETED` และอยู่ในวันเดียวกัน มิฉะนั้นปฏิเสธพร้อมข้อความชัดเจน
  2. set `status = VOIDED`, `voidedAt = now()`, `voidedById = <session user>`, `voidReason`
  3. สร้าง `StockTransaction(type=IN, saleId=sale.id, quantity, note="ยกเลิกบิล <saleNumber>")` ต่อบรรทัดของ
     `SaleItem` เพื่อคืนสต็อก
  4. เพิ่ม `product.quantity` กลับตามจำนวนที่คืน
- **ห้ามลบหรือแก้ไข `StockTransaction(OUT)` เดิม** — คงหลัก ledger append-only
- บิล `VOIDED` **ไม่นับรวม** ในยอดขาย Dashboard/Reports แต่ยังคงแสดงในประวัติการขายพร้อม badge สถานะ

### ส่วนลด
- ระดับท้ายบิลเท่านั้น (v1 ไม่มีส่วนลดรายสินค้า) หน่วยเป็นบาท, ต้อง `0 ≤ discount ≤ subtotal`

### หมวดหมู่สินค้า (Category)
- หมวดหมู่เป็น master data แยกต่างหาก ไม่ใช่ข้อความอิสระในฟอร์มสินค้าอีกต่อไป — ผู้ใช้เลือกจาก dropdown เท่านั้น
- ชื่อหมวดหมู่ต้องไม่ซ้ำ (unique) มิฉะนั้น validation ปฏิเสธ
- ลบหมวดหมู่ที่ยังมีสินค้าผูกอยู่ไม่ได้ — ต้องย้ายสินค้าออกจากหมวดหมู่นั้นก่อน (reassign เป็นหมวดหมู่อื่น) ระบบแจ้ง
  จำนวนสินค้าที่ผูกอยู่เมื่อลบไม่สำเร็จ

### ปิดการขายประจำวัน (Cashier Daily Closing)
- ปิดยอดได้ **หลายรอบต่อวัน** (2026-09-29 — เดิมวันละครั้ง ทำให้บิลที่ขายหลังปิดไม่ถูกนับในรอบใดเลย) · unique `(storeId, cashierId, closingDate, roundNo)`
  · รอบหนึ่ง = บิลของแคชเชียร์คนนั้นในวันนั้นที่ **ยังไม่ถูกปิดรอบ** ณ ตอนกด — ผูกด้วย `Sale.closingId` ในทรานแซคชันเดียวกับการสร้างรอบ
  (`updateMany where closingId null`) บิลที่ commit ระหว่างนั้นไปอยู่รอบถัดไปเอง · รอบ 1 ปิดได้แม้ไม่มีบิล · **รอบ 2 ขึ้นไปต้องมีบิลใหม่อย่างน้อย 1 ใบ**
  · หน้า `/pos/closing` เตือน "ขายหลังปิดรอบแล้ว n บิล" พร้อมฟอร์มปิดรอบถัดไป
- ระบบคำนวณสรุปยอดขายอัตโนมัติจาก `Sale` ของแคชเชียร์คนนั้นในวันนั้น (นับเฉพาะ `status = COMPLETED`): ยอดขายรวม,
  แยกตามวิธีชำระเงิน (เงินสด/โอน/QR), จำนวนบิล, จำนวนบิลที่ถูก void
- แคชเชียร์กรอกจำนวนเงินสดที่นับได้จริง (`countedCash`) ระบบคำนวณส่วนต่าง `difference = countedCash - totalCash`
  อัตโนมัติ (ค่าบวก = เงินเกิน, ค่าลบ = เงินขาด) — **v1 ไม่รวมเงินสดตั้งต้น/เปิดกะ** คำนวณจากยอดขายเงินสดวันนั้นล้วนๆ
- **ล็อก void รายบิล**: บิลที่ถูกนับในรอบแล้ว (`closingId` ไม่ null) void ไม่ได้ · บิลที่ขายหลังปิดรอบยัง void ได้ (และถูกนับเป็นบิลยกเลิกของรอบถัดไป)
  · void ใช้ `updateMany where { status: COMPLETED, closingId: null }` จึงไม่ชนกับการปิดรอบที่กำลังผูกบิลเดียวกัน (มีเทส concurrent)
- บันทึกการปิดยอด (`CashierClosing`) เป็นข้อมูล immutable — แก้ไข/ลบไม่ได้ผ่านหน้า UI ปกติ
- **เปิดรอบใหม่** (2026-09-30): ทางเดียวที่ย้อนรอบที่ปิดแล้วคือ `reopenCashierClosing` — สิทธิ์ `POS_CLOSING:EDIT` (ไม่ backfill = OWNER เท่านั้นจนกว่าจะติ๊กใน `/roles`)
  + **เหตุผล 5–200 ตัวอักษรบังคับ** · เปิดได้เฉพาะรอบล่าสุดที่ยังใช้อยู่ของคนนั้นในวันนั้น · ถอดบิลกลับเป็น `closingId = null` (void ได้อีก)
  · แถวเดิมไม่ลบ ตั้ง `reopenedAt/ById/Reason` (conditional update `where reopenedAt null` — กดพร้อมกันผ่านครั้งเดียว) · แคชเชียร์เจ้าของบิลปิดเป็นรอบถัดไป
  (เลขรอบต่อจากรอบสูงสุดรวมรอบที่ถูกเปิด) ฟอร์มใส่ยอดที่เคยนับไว้ให้ · สรุป/ยอดทั้งวัน/จำนวนรอบนับเฉพาะรอบที่ `reopenedAt` null
  · ประวัติการปิดยอดมีแถวสรุปรายวัน (ยอด · จำนวนบิล · บิลยกเลิก)

### MJD Mobile Order — กติกาธุรกิจ

#### เปิด/ปิด/รวมโต๊ะ (Table Session Lifecycle)
- สแกน QR (`STATIC` หรือ `DYNAMIC` ที่ `status = ACTIVE`) ที่โต๊ะ `status = EMPTY` → สร้าง `TableSession(status=OPEN,
  openedAt=now())` ใหม่ทันที ไม่ต้องรอพนักงานเปิดโต๊ะก่อน และตั้ง `Table.status = OPEN_NO_ORDER`
- สแกนซ้ำที่โต๊ะที่มี session `OPEN`/`AWAITING_BILL` อยู่แล้ว → พาไปที่ session เดิม (ไม่สร้างซ้ำ)
- **รวมโต๊ะ**: พนักงานเลือกโต๊ะรอง (ต้อง `status = EMPTY`) → ตั้ง `secondaryTable.primaryTableId = primaryTable.id`,
  `secondaryTable.status = OCCUPIED_MERGED` — ออร์เดอร์/บิลทั้งหมดหลังจากนี้วิ่งเข้า `TableSession` ของโต๊ะหลัก
  เท่านั้น โต๊ะรอง**สั่งของเองไม่ได้**อีก (QR ของโต๊ะรองถ้าถูกสแกนให้ redirect ไปที่ session ของโต๊ะหลัก)
- **ยกเลิกการรวมโต๊ะ** ทำได้เฉพาะตอน session ของโต๊ะหลักยังไม่ปิดบิล — คืนโต๊ะรองเป็น `EMPTY`, ล้าง `primaryTableId`
- ปิดบิลสำเร็จ (ดูหัวข้อการชำระเงินด้านล่าง) → ทั้งโต๊ะหลักและโต๊ะรองทั้งหมดที่ผูกอยู่กลับเป็น `EMPTY` พร้อมกันใน
  transaction เดียว
- "ยกเลิกโต๊ะ" (ปุ่มทั้งชุดจากหน้ารายละเอียดออร์เดอร์ต่อโต๊ะ) → `TableSession.status = CANCELLED`, cascade ยกเลิก
  ทุก `MobileOrderItem` ที่ยัง `AWAITING_KITCHEN`/`COOKING`/`READY`, **ไม่สร้าง Sale** (ยังไม่มีการจ่ายเงิน) —
  คนละกลไกกับการ Void บิล (F6) ซึ่งเกิดหลังจ่ายเงินแล้วเท่านั้น

#### สถานะรายการอาหารและการยกเลิกรายรายการ
- `AWAITING_KITCHEN → COOKING`: เฉพาะร้านที่ `StoreSettings.hasKDS = true` และครัวกด "เริ่มทำ" บน KDS
- `COOKING → READY`: ครัวกด "เสร็จ/พร้อมเสิร์ฟ" บน KDS
- ร้านที่ `hasKDS = false`: **ไม่มีสถานะ `COOKING`/`READY` อัตโนมัติ** — พนักงานหน้าร้านกด "เสิร์ฟอาหารแล้ว" บนหน้า
  รายละเอียดออร์เดอร์ต่อโต๊ะ เปลี่ยนจาก `AWAITING_KITCHEN` ตรงไป `SERVED` ทันที
- **ยกเลิกรายการอาหารทีละรายการอนุญาตเฉพาะตอน `status = AWAITING_KITCHEN` เท่านั้น** — ปุ่มยกเลิกใน UI ต้องถูก
  ซ่อน/ปิดทันทีที่สถานะเปลี่ยนเป็น `COOKING` ขึ้นไป และฝั่ง server ต้องปฏิเสธ (conditional update ที่ `WHERE`
  ทับสถานะ) แม้ UI ไม่ทันอัปเดต — pattern เดียวกับกันขายเกินสต็อกใน F3/F5

#### QR Code วงจรชีวิต
- `STATIC`: ไม่มีวันถูก invalidate อัตโนมัติ — ใช้ซ้ำได้ทุกรอบลูกค้า เหมาะกับร้านทั่วไป
- `DYNAMIC`: ถูกตั้ง `status = INVALIDATED` **อัตโนมัติทันทีที่ปิดบิลสำเร็จ** (ในทรานแซคชันเดียวกับปิด
  `TableSession`) — เหมาะกับร้านที่คุมรอบโต๊ะเข้มงวด (บุฟเฟต์) เพราะ QR ใบเดิมใช้สั่งของไม่ได้อีก ต้องให้พนักงาน
  พิมพ์ใบใหม่ก่อนลูกค้ารอบถัดไปนั่ง
- สแกน QR ที่ `status = INVALIDATED` → หน้าลูกค้าแสดงข้อความ "กรุณาแจ้งพนักงานให้เปิดโต๊ะใหม่" ไม่สร้าง session
  ใหม่เอง

#### การแจ้งเตือนพนักงาน (Call Staff / Check Bill)
- ทั้งการ์ดในหน้า**ผังโต๊ะ (F11)** และการ์ดในหน้า**การแจ้งเตือน (F12)** ต้องแสดง **2 จุดเพิ่มเติมเสมอ**: (1) เวลาที่
  เปิดโต๊ะ (`TableSession.openedAt` format นาฬิกา เช่น "14:32") และ (2) เปิดโต๊ะมาแล้วกี่นาที (คำนวณ
  `now() - openedAt` แบบ derived, refresh ทุกนาทีบน client) — **ไม่ใช่ฟิลด์ schema ใหม่** ทั้งคู่มาจาก join
  `Notification.tableSessionId → TableSession.openedAt` ที่มีอยู่แล้ว
- `Notification` ที่ `status = PENDING` แสดงในโซน "ด่วน-ยังไม่รับทราบ" พร้อม badge เด่น; กด "รับทราบ" →
  `ACKNOWLEDGED`, ย้ายไปโซนล่าง — การรับทราบไม่ลบสถานะฐาน (`ORDERED`/`AWAITING_BILL`) ของโต๊ะ เป็นแค่ badge
  ซ้อนทับ

#### การชำระเงินและปิดบิลอัตโนมัติ
- **PromptPay**: server สร้าง QR ชำระเงินตอนลูกค้ากด "ชำระเงิน" → bank webhook ยิงกลับมายืนยัน (ต้อง idempotent
  ด้วย unique payment reference กันยิงซ้ำ) → สร้าง `Sale(channel=MOBILE_ORDER, paymentMethod=PROMPTPAY)` +
  `SaleItem[]` จากรายการที่ไม่ถูกยกเลิก → ปิด `TableSession` อัตโนมัติทันที ไม่ต้องรอพนักงาน
- **Card/EDC**: พนักงานกดยืนยัน "ชำระด้วยบัตรสำเร็จแล้ว" หลังเครื่อง EDC ที่เคาน์เตอร์ตัดบัตรจริงนอกระบบ → สร้าง
  `Sale(paymentMethod=CARD)` เหมือนกัน แล้วปิดโต๊ะ
- บวก `serviceChargePercent` จาก `StoreSettings` เข้า `Sale.subtotal` ก่อนคำนวณ `total` ถ้า > 0
- ปิดโต๊ะสำเร็จ (ทั้งสองวิธี) → invalidate DYNAMIC QR + คืนสถานะโต๊ะทั้งหมดในกลุ่มรวมเป็น `EMPTY` ในทรานแซคชันเดียว

#### LINE Notification
- ส่ง `ORDER_CONFIRMED` ทันทีที่ `MobileOrder` ถูกสร้าง (ลูกค้ากดยืนยันออร์เดอร์)
- ส่ง `FOOD_READY` เมื่อรายการเปลี่ยนเป็น `READY` (มี KDS) **หรือ** `SERVED` โดยตรงจาก `AWAITING_KITCHEN` (ไม่มี
  KDS) — สองเส้นทางส่งข้อความ push ประเภทเดียวกัน เพราะความหมายที่ลูกค้าเห็นเหมือนกัน ("อาหารพร้อม/เสิร์ฟแล้ว")
- ส่ง `PAYMENT_SUCCESS` ทันทีที่ปิดบิลสำเร็จ (ทั้ง PromptPay/Card)
- ทุกครั้งบันทึก `LineNotificationLog` พร้อม `success` — ส่งไม่สำเร็จไม่ทำให้ transaction การชำระเงิน/ปิดบิล fail
  (LINE เป็น best-effort ไม่ใช่ source of truth)

#### CRM/สมาชิก (MVP)
- สมัครด้วยเบอร์โทรอย่างเดียว บนหน้า payment-success — เบอร์ซ้ำ = login เข้าบัญชีเดิม ไม่ใช่สร้างซ้ำ
- ให้แต้มอัตโนมัติทันทีที่ `Sale` ที่มี `tableSessionId` ที่ลูกค้าคนนั้นผูกไว้ถูกสร้าง (อัตราแต้มกำหนดเป็นค่าคงที่
  config ได้ เช่น 1 แต้ม/25 บาท)
- **v1 ไม่มีการใช้แต้มแลกส่วนลด/ของรางวัล (redemption)** — ดู [§7](#7-out-of-scope-v1)

---

## 4. ระบบสิทธิ์ผู้ใช้ (Better Auth + Role-Based Permission)

> ⛔ **ทั้งหัวข้อนี้อยู่นอกขอบเขต v1** — พิมพ์เขียวสำหรับเฟสถัดไป (ดู [§7 Out of Scope](#7-out-of-scope-v1))
> ใน v1 ผู้ใช้ทุกคนที่ล็อกอินสำเร็จเข้าถึงได้ทุกหน้าและทำได้ทุก action เท่ากัน

เมื่อยกมาทำจริง ทุกหน้า/ทุกฟีเจอร์ในเอกสารนี้ (F1–F9) จะถูกครอบด้วยชั้นสิทธิ์นี้เพิ่มเติม — ตรรกะธุรกิจของแต่ละ
ฟีเจอร์ไม่เปลี่ยน เพียงแต่ผู้ใช้ต้อง**มีสิทธิ์ที่เหมาะสมก่อนถึงจะเข้าหน้า/กดปุ่มนั้นได้**

### หลักการ
- ใช้ **Better Auth** เป็น authentication เหมือนเดิม (login/register/forgot-password/reset-password + session)
  แล้วต่อยอด **authorization** ด้วย `Role` + `RolePermission` ของระบบเอง โดยเพิ่ม `roleId` เข้าไปในตาราง
  `user` ของ Better Auth ผ่าน `additionalFields`
- แต่ละหน้า/โมดูล (`ResourceKey`) กำหนดสิทธิ์ได้ 4 ระดับย่อยที่**เลือกได้อิสระเป็นชุด** (`PermissionAction[]`):
  **View** (ดู/เข้าหน้าได้) · **Add** (สร้างใหม่) · **Edit** (แก้ไข/อัปเดต) · **Delete** (ลบ/ยกเลิก)
  — หน้าจัดการ Role มีปุ่มลัด **"Full"** (เลือกครบทั้ง 4) และ **"Readonly"** (เลือกเฉพาะ View) ให้กดรวดเดียว
  แทนการติ๊กทีละช่อง
- action ที่ไม่มีความหมายกับบาง resource ถูก **disable ในตาราง matrix** ไม่ให้เลือก (ดูตารางด้านล่าง) เพราะ
  ฝืนกติกาเดิมของระบบ (เช่น ledger ที่แก้/ลบย้อนหลังไม่ได้)

### Action ที่มีความหมายต่อแต่ละหน้า
| Resource | View | Add | Edit | Delete | หมายเหตุ |
|---|---|---|---|---|---|
| `DASHBOARD` | ✅ | – | – | – | ดูอย่างเดียวเสมอ |
| `PRODUCTS` | ✅ | ✅ | ✅ | ✅ | CRUD ครบตาม F1 |
| `CATEGORIES` | ✅ | ✅ | ✅ | ✅ | CRUD ครบตาม F8 |
| `STOCK_IN` | ✅ | ✅ | – | ✅ | ใบรับสินค้า (F30) · DELETE = ยกเลิกเอกสาร (สร้างรายการชดเชย ledger ยังไม่ลบ/ไม่แก้) |
| `STOCK_OUT` | ✅ | ✅ | – | ✅ | ใบเบิกสินค้า (F30) · DELETE = ยกเลิกเอกสาร |
| `STOCK_ADJUST` | ✅ | ✅ | – | ✅ | *(Phase 21)* ใบปรับยอดสต็อก · **ไม่ backfill ให้บทบาทเดิม** — ร้านเดิมมีแค่ OWNER จนกว่าจะติ๊กใน `/roles` · ร้านใหม่: preset "ผู้ดูแลระบบ" ได้เต็ม |
| `POS` | ✅ | ✅ | – | – | Add = ทำการขาย/checkout (F5) |
| `POS_HISTORY` | ✅ | – | – | ✅ | Delete = สิทธิ์กดปุ่ม **Void** บิล (F6) |
| `POS_CLOSING` | ✅ | ✅ | – | – | Add = สิทธิ์กดปิดยอด (F9) |
| `REPORTS` | ✅ | – | – | – | ดูอย่างเดียวเสมอ (F7) |
| `USERS` | ✅ | ✅ | ✅ | ✅ | Edit ครอบคลุมการเปลี่ยน Role ผู้ใช้อื่นด้วย — หน้า `/roles` ใช้สิทธิ์ `USERS:EDIT` เดียวกัน ไม่มี resource แยก |
| `AI_ASSISTANT` | ✅ | – | – | – | *(Phase 22)* ใช้ผู้ช่วย AI · โผล่เฉพาะร้านที่ผู้ดูแลแพลตฟอร์มเปิดและเซิร์ฟเวอร์มี key · ค่าเริ่มต้นมีแค่ OWNER |
| `CLOSING_VARIANCE` | ✅ | – | – | – | *(Phase 22)* ถามส่วนต่างปิดยอดของพนักงานคนอื่นผ่านผู้ช่วย · backfill ให้ผู้ดูแลระบบ/ผู้จัดการร้านเท่านั้น |

### บทบาทเริ่มต้น (seed)
| บทบาท | สรุปสิทธิ์ |
|---|---|
| **ผู้ดูแลระบบ** (`isSystem=true`) | Full ทุก resource รวม `USERS` — แก้ชื่อ/ลบบทบาทนี้ไม่ได้ |
| **ผู้จัดการร้าน** | Full บน `DASHBOARD/PRODUCTS/CATEGORIES/STOCK_IN/STOCK_OUT/POS/POS_HISTORY/POS_CLOSING/REPORTS`, Readonly บน `USERS` |
| **แคชเชียร์** | Full บน `POS/POS_HISTORY/POS_CLOSING`, Readonly บน `DASHBOARD/PRODUCTS/CATEGORIES/REPORTS`, ไม่มีสิทธิ์ (`[]`) บน `STOCK_IN/STOCK_OUT/USERS` → เมนูเหล่านี้ไม่แสดง |

### กติกาบังคับใช้ (Enforcement)
- ตรวจสิทธิ์ **2 ชั้นเสมอ**: (1) **Page guard** ฝั่ง server เช็ค `VIEW` ก่อน render ทุกหน้า — ไม่ผ่าน → redirect ไป
  หน้า Access Denied และซ่อนเมนูนั้นออกจาก Sidebar ทันที (2) **Action guard** ทุก Server Action ที่มีผลต่อข้อมูล
  ต้องเช็ค `ADD`/`EDIT`/`DELETE` ของ resource นั้นก่อนทำงานเสมอ — ห้ามพึ่งพา UI ฝั่ง client (ปุ่มซ่อน/ปิด) อย่าง
  เดียว เพราะ Server Action ถูกเรียกตรงได้
- ปุ่ม "เพิ่ม/แก้ไข/ลบ" ในแต่ละหน้าแสดงเฉพาะเมื่อผู้ใช้มีสิทธิ์ action ที่ตรงกันของ resource นั้น
- ผู้ใช้ที่ `roleId = null` (ยังไม่ถูกกำหนดบทบาท) เข้าถึงได้เฉพาะ `/settings` (แก้โปรไฟล์ตัวเอง) — หน้าอื่นทั้งหมด
  ถือว่าไม่มีสิทธิ์ `VIEW` โดยปริยาย
- เปลี่ยน Role ของผู้ใช้แล้วมีผลทันทีในคำขอถัดไป (ตรวจสิทธิ์จาก DB สดทุกครั้ง ไม่ cache ข้ามคำขอนานเกินควร)
- **ห้ามลบหรือแก้บทบาท `isSystem=true`** และ **ห้ามลบ/เปลี่ยน Role ของผู้ใช้คนสุดท้ายที่เป็น "ผู้ดูแลระบบ"**
  เพื่อกันระบบเหลือผู้ใช้ 0 คนที่จัดการสิทธิ์ได้

---

## 5. ฟีเจอร์ทั้งหมด + Acceptance Criteria

### F1 — จัดการสินค้า (Product CRUD)
สร้าง / อ่าน / แก้ไข / ลบ สินค้า พร้อม SKU

**Acceptance Criteria**
- [x] สร้างสินค้าใหม่ได้ โดยระบุ name, category, unit, price, reorderPoint
- [x] SKU สร้างอัตโนมัติแบบไม่ซ้ำ (`SKU-1001`, `SKU-1002`, …) หรือผู้ใช้กรอกเองได้
- [x] บันทึก SKU ซ้ำ → ระบบปฏิเสธพร้อมข้อความแจ้งเตือน
- [x] แสดงรายการสินค้าทั้งหมด พร้อมค้นหา/กรองตามชื่อหรือหมวดหมู่
- [x] แก้ไขข้อมูลสินค้าได้ (ยกเว้นการแก้ quantity ตรง ๆ — ต้องผ่าน Stock In/Out หรือ POS)
- [x] ลบสินค้าได้ พร้อมยืนยันก่อนลบ
- [x] ฟิลด์ตัวเลข (price, reorderPoint) ต้องเป็นค่าไม่ติดลบ มิฉะนั้น validation ปฏิเสธ

### F2 — รับสินค้าเข้าคลัง (Stock In)
บันทึกการรับสินค้าและเพิ่มยอดคงเหลือ

**Acceptance Criteria**
- [x] เลือกสินค้า + ระบุจำนวน (> 0) + หมายเหตุ (optional) แล้วบันทึกได้
- [x] บันทึกสำเร็จ → สร้าง `StockTransaction(type=IN)` และ `product.quantity` เพิ่มขึ้นตามจำนวน
- [x] การสร้างรายการ + อัปเดตยอด อยู่ใน transaction เดียว (ล้มเหลวพร้อมกันทั้งคู่ถ้ามี error)
- [x] จำนวน ≤ 0 → validation ปฏิเสธ

### F3 — เบิกจ่ายสินค้า (Stock Out) + กันเบิกเกิน
บันทึกการเบิกและลดยอดคงเหลือ โดยห้ามเบิกเกินที่มี

**Acceptance Criteria**
- [x] เลือกสินค้า + ระบุจำนวน (> 0) + หมายเหตุ (ผู้เบิก/แผนก/เหตุผล) แล้วบันทึกได้
- [x] **ถ้า `quantity > product.quantity` → ระบบปฏิเสธ ไม่ตัดสต็อก และไม่สร้าง transaction** พร้อมข้อความชัดเจน
- [x] บันทึกสำเร็จ → สร้าง `StockTransaction(type=OUT)` และ `product.quantity` ลดลงตามจำนวน
- [x] การตรวจยอด + สร้างรายการ + หักสต็อก อยู่ใน `prisma.$transaction` เดียวกัน (กัน race condition)
- [x] ยอดคงเหลือหลังเบิกต้องไม่ติดลบเสมอ

### F4 — Dashboard + แจ้งเตือนสินค้าใกล้หมด
ภาพรวมสต็อกและรายการที่ต้องเติม

**Acceptance Criteria**
- [x] แสดงสรุป: จำนวนสินค้าทั้งหมด, มูลค่าสต็อกรวม (Σ quantity × price), จำนวนรายการใกล้หมด
- [x] แสดงรายการสินค้าที่ `quantity ≤ reorderPoint` เป็นการ์ด/ตารางแจ้งเตือน
- [x] มี Badge/ตัวเลขนับจำนวนสินค้าใกล้หมดใน navigation
- [x] แสดงรายการเคลื่อนไหวล่าสุด (recent transactions)
- [x] เมื่อ Stock In จนเกิน reorderPoint แล้ว รายการนั้นหลุดจากการแจ้งเตือนทันที

### F5 — ขายหน้าร้าน (POS Checkout)
- [x] เพิ่มสินค้าลงตะกร้าได้ (ค้นหาด้วยชื่อ/SKU), ปรับจำนวน/ลบรายการก่อน checkout จริง
- [x] ใส่ส่วนลดท้ายบิลได้ (บาท), ระบบตรวจ `0 ≤ discount ≤ subtotal`
- [x] เลือกวิธีชำระเงิน CASH/TRANSFER/QR ได้; กรณี CASH คำนวณเงินทอนถูกต้อง real-time
- [x] Checkout เป็น `prisma.$transaction` เดียว: สร้าง Sale+SaleItem + สร้าง StockTransaction(OUT) + ลด quantity พร้อมกัน
- [x] **ถ้าบรรทัดใดในตะกร้าขอจำนวนเกินสต็อกที่มี → ปฏิเสธทั้งบิล ไม่ตัดสต็อกบางส่วน** พร้อมข้อความชัดเจนว่าสินค้าใดไม่พอ
- [x] หลัง checkout สำเร็จ แสดงใบเสร็จบนหน้าจอและพิมพ์ผ่าน browser ได้
- [x] เลขที่บิล (`saleNumber`) ไม่ซ้ำกันเสมอ แม้ขายพร้อมกันหลาย session (auto-gen ปลอดภัยจาก race condition)

### F6 — Void บิล (Same-day Cancellation)
- [x] Void บิลได้เฉพาะบิลที่ `status = COMPLETED` และขายในวันเดียวกับที่กด void
- [x] Void บิลที่ข้ามวันแล้ว → ระบบปฏิเสธพร้อมข้อความชัดเจน
- [x] Void สำเร็จ → สร้าง `StockTransaction(IN)` ชดเชยครบทุกบรรทัด และ `product.quantity` คืนถูกต้อง
- [x] Void ไม่ลบ/แก้ไข `StockTransaction(OUT)` เดิมที่เกิดตอนขาย
- [x] บิล `VOIDED` ไม่ถูกนับในยอดขายรวมของ Dashboard/Reports แต่ยังปรากฏในประวัติการขายพร้อมสถานะ

### F7 — Dashboard/Reports สำหรับยอดขาย
- [x] Dashboard แสดง**ยอดขายวันนี้** (Σ `total` ของ `Sale` ที่ `status = COMPLETED` และ `createdAt` = วันนี้) และ
      **จำนวนบิลวันนี้** ถูกต้องตรงกับข้อมูล Sale จริง พร้อม**รายการขายล่าสุด**คู่กับ recent stock transactions เดิม
- [x] `/reports` แสดงกราฟยอดขายรายวันย้อนหลัง 30 วัน, สินค้าขายดี Top N (group by `productId` จาก `SaleItem`),
      สัดส่วนวิธีชำระเงิน (CASH/TRANSFER/QR) ถูกต้อง
- [x] เมื่อ void บิล ตัวเลขใน Dashboard/Reports อัปเดตให้ไม่นับบิลนั้นทันที

### F8 — จัดการหมวดหมู่สินค้า (Category CRUD)
- [x] สร้าง/แก้ไข/ลบหมวดหมู่สินค้าได้
- [x] ชื่อหมวดหมู่ซ้ำ → ระบบปฏิเสธพร้อมข้อความแจ้งเตือน
- [x] ลบหมวดหมู่ที่มีสินค้าผูกอยู่ไม่ได้ → แจ้งจำนวนสินค้าที่ผูกอยู่
- [x] ฟอร์มสินค้า (สร้าง/แก้ไข) เลือกหมวดหมู่จาก dropdown ที่ดึงจากตาราง Category เท่านั้น
- [x] หน้ารายการสินค้า/ตะกร้า POS กรองตามหมวดหมู่ได้ถูกต้อง (อิง `categoryId`)

### F9 — ปิดการขายประจำวันของแคชเชียร์ (Cashier Daily Closing)
- [x] แคชเชียร์เปิดหน้าปิดยอด เห็นสรุปยอดขายวันนี้ของตัวเอง (ยอดรวม, แยกตามวิธีชำระเงิน, จำนวนบิล, จำนวนบิล voided)
      คำนวณจากข้อมูลจริงอัตโนมัติ ไม่ต้องกรอกเอง
- [x] กรอกเงินสดที่นับได้จริงแล้วระบบคำนวณส่วนต่าง (ขาด/เกิน) ให้ทันที
- [x] ยืนยันปิดยอดสำเร็จ → สร้าง `CashierClosing` 1 record ต่อรอบ · ปิดได้หลายรอบต่อวัน (2026-09-29) รอบถัดไปนับเฉพาะบิลที่ยังไม่ถูกปิด
- [x] บิลที่ถูกนับในรอบแล้วกด Void ไม่ได้อีก (ปุ่ม Void ถูกปิด/ระบบปฏิเสธ) · บิลที่ขายหลังปิดรอบยัง void ได้
- [x] ดูประวัติการปิดยอดย้อนหลังได้ (รายวัน ต่อแคชเชียร์)

### F10 — ระบบสิทธิ์ผู้ใช้ (Role & Permission Management)
> ⛔ **นอกขอบเขต v1** — พิมพ์เขียวสำหรับเฟสถัดไป (ดู [§7 Out of Scope](#7-out-of-scope-v1))
> Acceptance Criteria ด้านล่างไม่นับรวมใน Definition of Done ของ v1

- [x] ผู้ที่มีสิทธิ์ `USERS:EDIT` สร้าง/แก้ไข/ลบ Role ได้ (ยกเว้น Role ระบบ "ผู้ดูแลระบบ" แก้ชื่อ/ลบไม่ได้)
- [x] กำหนดสิทธิ์ต่อ Role แบบตาราง matrix ต่อหน้า: เลือก View/Add/Edit/Delete แยกช่อง หรือกดปุ่มลัด "Full"/"Readonly"
- [x] Action ที่ไม่มีความหมายกับ resource นั้น (เช่น Edit/Delete บน Stock In/Stock Out) ถูก disable ในตาราง ไม่ให้เลือก
- [x] กำหนด Role ให้ผู้ใช้แต่ละคนได้จากหน้า `/users`
- [x] ผู้ใช้ที่ยังไม่มี Role เข้าได้เฉพาะหน้า `/settings` หน้าอื่นทั้งหมดถูกปฏิเสธและไม่แสดงในเมนู
- [x] ไม่มีสิทธิ์ View หน้าใด → เมนูนั้นหายไปจาก Sidebar และเข้า URL ตรง ๆ ถูก redirect ไปหน้า Access Denied
- [x] ไม่มีสิทธิ์ Add/Edit/Delete → ปุ่มที่เกี่ยวข้องในหน้านั้นถูกซ่อน/ปิดใช้งาน และ Server Action ปฏิเสธคำขอแม้เรียกตรง
- [x] ห้ามลบ/เปลี่ยน Role ของผู้ใช้คนสุดท้ายที่เป็น "ผู้ดูแลระบบ" (กันระบบไม่มีผู้ดูแลเหลือ)

### F11 — ผังโต๊ะ (Table Overview + รวมโต๊ะ)
- [x] แสดงตารางโต๊ะทั้งหมดเป็น grid พร้อม filter chip นับจำนวนต่อสถานะ (ว่าง/เปิดโต๊ะ/สั่งแล้ว/รอเช็กบิล/
      ต้องการความช่วยเหลือ)
- [x] **การ์ดแต่ละโต๊ะที่ไม่ว่างแสดงเวลาที่เปิดโต๊ะ (นาฬิกา) และระยะเวลาที่เปิดโต๊ะ (นาที) พร้อมกันเสมอ**
- [x] รวมโต๊ะได้ (เลือกโต๊ะหลัก + โต๊ะรองที่ต้องว่าง) — โต๊ะรองเปลี่ยนเป็น "ไม่ว่าง/รวมกับโต๊ะหลัก" ทันที และบิล
      รวมเข้าโต๊ะหลักทั้งหมด
- [x] ยกเลิกการรวมโต๊ะได้ก่อนปิดบิล — โต๊ะรองกลับเป็นว่าง
- [x] คลิกการ์ดโต๊ะที่ไม่ว่าง → ไปหน้ารายละเอียดออร์เดอร์ต่อโต๊ะ (F13)

### F12 — การแจ้งเตือน (Call Staff / Check Bill Notifications)
- [x] แยกโซน "ด่วน-ยังไม่รับทราบ" กับ "รับทราบแล้ว"
- [x] แต่ละการ์ดแสดงโต๊ะ, ประเภท (เรียกพนักงาน/เช็กบิล), ข้อความ/เหตุผล, เวลาสัมพัทธ์ของการแจ้งเตือนเอง
      **และเพิ่มเวลาที่เปิดโต๊ะ (นาฬิกา) + เปิดโต๊ะมาแล้วกี่นาที ของโต๊ะนั้น**
- [x] กด "รับทราบ" ย้ายการ์ดไปโซนล่างทันที (real-time ไม่ต้อง refresh หน้า)

### F13 — รายละเอียดออร์เดอร์ต่อโต๊ะ (Table Order Detail)
- [x] Header แสดงโต๊ะ, เวลาเปิดโต๊ะ, เลขออร์เดอร์, ประเภท QR, ปุ่ม "ยกเลิกโต๊ะ" (ทั้งชุด)
- [x] รายการอาหารแสดง badge สถานะต่อรายการ (รอครัวรับ/กำลังปรุง/เสิร์ฟแล้ว) + ตัวปรับจำนวน
      > **ตัวปรับจำนวน — ตัดสินใจ 2026-09-17**: **ลดจำนวน**ได้เฉพาะรายการที่ครัวยังไม่รับ (`AWAITING_KITCHEN`) เท่านั้น
      > ของที่ครัวเริ่มทำแล้วต้องคิดเงิน · ทำแบบ ledger — `reduceOrderItemQuantity` ยกเลิกแถวเดิม (บันทึก `cancelledById` +
      > `cancelReason = "ลดจำนวนจาก N เป็น M"`) แล้วสร้างแถวใหม่ตามจำนวนใหม่ในทรานแซคชันเดียว ด้วย conditional update
      > ตัวเดียวกับยกเลิกรายการ (กติกาข้อ 7 · มีเทส concurrent กับครัวกดเริ่มทำ) · สิทธิ์ `MO_TABLES:DELETE` เท่ากับปุ่มยกเลิก
      > · **เพิ่มจำนวน** = ปุ่ม "สั่งเพิ่ม" พาไปจอขาย (`/mobile-order/pos?table=<id>`) เป็นรอบใหม่ → ครัวได้ทิกเก็ตใหม่
      > ไม่มี action แก้จำนวนขึ้น · ลดเหลือ 0 = ใช้ยกเลิกรายการ (ต้องมีเหตุผล)
- [x] **ปุ่มยกเลิกรายการทีละรายการปรากฏเฉพาะรายการที่ `status = รอครัวรับ`** — หายไปทันทีที่ครัวเริ่มทำ (กด server
      ตรงก็ถูกปฏิเสธเช่นกัน)
- [x] log ประวัติการแจ้งเตือนของโต๊ะนี้แสดงอยู่ในหน้าเดียวกัน
- [x] Footer: ยอดรวม, พิมพ์ทิกเก็ตซ้ำ, ปุ่มไปหน้าปิดบิล

### F14 — สั่งอาหารผ่าน QR Code (Customer Ordering Flow)
- [x] สแกน QR → เปิด/เข้า session อัตโนมัติ ไม่ต้องรอพนักงาน
- [x] เมนูแสดงกลุ่มเมนูแนะนำ (สูงสุด 6 รายการ) แยกจากเมนูปกติ
- [x] เลือกสินค้า → หน้ากำหนดรายละเอียด (modifier group แบบ radio/checkbox ตาม `selectionType`, โน้ตถึงครัว) →
      ใส่ตะกร้า
- [x] ตะกร้าแก้จำนวน/ลบได้ก่อนกดยืนยัน — ยืนยันแล้วแก้ไม่ได้ (ต้องรอสถานะ "รอครัวรับ" แล้วให้พนักงานยกเลิกแทน)
- [x] "สั่งเพิ่ม" สร้าง `MobileOrder` รอบใหม่ในเซสชันเดิมได้ตลอดจนกว่าจะเช็กบิล

### F15 — เรียกพนักงาน (Call Staff)
- [x] มี preset reason chip + free text
- [x] กดแล้วขึ้นแจ้งเตือนที่หน้า Notifications (F12) แบบ real-time ภายในไม่กี่วินาที

### F16 — เช็กบิล (Check Bill)
- [x] กดแล้ว server ถามยอดปัจจุบันจาก POS แล้วส่งกลับให้ลูกค้าเห็นยอดก่อนเลือกวิธีจ่าย
- [x] ตั้ง `TableSession.status = AWAITING_BILL`, โต๊ะขึ้นสถานะ "รอเช็กบิล" บนผังโต๊ะ

### F17 — ชำระเงิน (PromptPay + Card/EDC) และปิดโต๊ะอัตโนมัติ
- [x] เลือกวิธีจ่าย: PromptPay (default) หรือ Card ที่เคาน์เตอร์ — `/order/[qrToken]/pay`
- [x] PromptPay: แสดง QR + countdown, auto-poll สถานะ, webhook ยืนยันแล้วปิดโต๊ะให้อัตโนมัติโดยลูกค้าไม่ต้องกด
      อะไรเพิ่ม
      > payload EMVCo สร้างเองที่ `lib/promptpay.ts` (ตั้งค่าด้วย env `PROMPTPAY_ID`) ไม่ผูกกับผู้ให้บริการ
      > รายใด · **ยังไม่ได้ต่อ provider จริง** — เปิดใช้เส้นทางอัตโนมัติด้วย `PAYMENT_WEBHOOK_SECRET`
      > (ไม่ตั้ง = endpoint ตอบ 503 และร้านปิดบิลด้วยมือจากหน้า billing ได้ตามปกติ)
- [x] Card: พนักงานกดยืนยันจากฝั่ง POS หลัง EDC ตัดบัตรสำเร็จ → ปิดโต๊ะอัตโนมัติเช่นกัน
- [x] ปิดโต๊ะสำเร็จ → สร้าง `Sale`+`SaleItem` ที่ปรากฏถูกต้องใน `/pos/history`, Dashboard, Reports เหมือนบิลขาย
      หน้าร้าน
- [x] DYNAMIC QR ของโต๊ะนั้นถูก invalidate ทันที; STATIC QR ไม่ถูกแตะต้อง

### F18 — Kitchen Display System (KDS) + fallback ไม่มี KDS
- [x] KDS แสดงทิกเก็ต 3 คอลัมน์ (ใหม่/กำลังปรุง/พร้อมเสิร์ฟ) พร้อมตัวนับเวลาที่ผ่านไปต่อทิกเก็ต
- [x] กด "เริ่มทำ"/"เสร็จ" เปลี่ยนสถานะกลับไปที่ POS (ผ่าน auto-refresh 10 วิ บน KDS / 15 วิ บนผังโต๊ะ)
- [x] ร้านที่ `hasKDS = false` ไม่มีหน้านี้เลย — สถานะจัดการทั้งหมดจากหน้ารายละเอียดออร์เดอร์โต๊ะ (F13) แทน
- [x] ทิกเก็ตพิมพ์ได้ทันทีที่ออร์เดอร์เข้า ไม่ว่าร้านจะมี KDS หรือไม่ (ปุ่มทิกเก็ต PDF อยู่ทั้งบน KDS
      และหน้ารายละเอียดโต๊ะ — พิมพ์กับ KDS ทำงานคู่ขนานกัน ไม่ใช่ทางเลือกแทนกัน)
      คู่ขนานกันได้ ไม่ใช่ทางเลือกแทนกัน)

### F19 — แจ้งเตือนผ่าน LINE
- [ ] ส่ง push 3 จุด: ยืนยันออร์เดอร์, อาหารพร้อม/เสิร์ฟแล้ว, ชำระเงินสำเร็จ
- [ ] ส่งไม่สำเร็จไม่กระทบ flow หลัก (บันทึก log ไว้ตรวจสอบภายหลัง)

### F20 — จัดการ QR Code (Static/Dynamic)
- [x] เลือกประเภท QR ต่อโต๊ะหรือเป็นช่วง (bulk) ได้
- [x] ดาวน์โหลด/สั่งพิมพ์ QR ทีละใบหรือทั้งชุด
- [x] DYNAMIC ที่ invalidate แล้ว มีปุ่ม "พิมพ์ใบใหม่" สร้าง token ใหม่ทันที

### F21 — POS Manager: ตั้งค่าธีม/แบรนด์/เมนูเด่น
- [x] แก้ไข cover/logo/สีธีม/ชื่อร้านผ่านหน้าเว็บได้ ไม่ต้องแก้โค้ด — สีธีมมีผลเฉพาะ route group
      `(customer)` โดย override `--brand` เป็น inline style บน `<body>` (ไม่ generate CSS ต่อร้าน)
      > สีถูกบังคับเป็น hex 6 หลักด้วย zod ก่อนลง inline style · ลิงก์รูปรับเฉพาะ http/https หรือ path
      > ภายในเว็บ (กัน `javascript:` และ `data:`)
      `(customer)` โดย override `--brand` เป็น inline style บน `<body>` (ไม่ generate CSS ต่อร้าน)
- [x] จัดลำดับ/ปักหมุดเมนูแนะนำสูงสุด 6 รายการ (validation ปฏิเสธรายการที่ 7 ที่ server ไม่ใช่แค่ปิดปุ่มบน UI)
- [x] **โหมดเริ่มต้นของจอขายอาหาร** (`StoreSettings.posDefaultMode` — 2026-09-17): ขายเข้าโต๊ะ / กลับบ้าน — หน้า
      `/mobile-order/pos` เปิดในโหมดนี้ทุกครั้ง (ยกเว้นเข้าจาก "สั่งเพิ่ม" ของโต๊ะที่เป็นโหมดโต๊ะเสมอ) · เจ้าของร้านตั้งที่ตั้งค่าร้าน
- [x] สลับ `hasKDS` ได้ — **ปฏิเสธการสลับถ้ามี `TableSession` ที่เปิดอยู่อย่างน้อย 1 โต๊ะ**
      (เช็คในทรานแซคชันเดียวกับการเขียน ไม่ใช่เช็คก่อนแล้วค่อยเขียน)

### F22 — สมัครสมาชิก & สะสมแต้ม (CRM/Membership MVP)
> ⛔ **การใช้แต้มแลกส่วนลด/ของรางวัล (redemption), ระดับสมาชิก/tier, ระบบข้ามสาขา (multi-branch) อยู่นอกขอบเขต
> v1** — พิมพ์เขียวสำหรับเฟสถัดไป (ดู [§7 Out of Scope](#7-out-of-scope-v1))

- [x] สมัครด้วยเบอร์โทรบนหน้า payment-success ได้ทันที ไม่ต้อง scan ใบเสร็จภายหลัง
- [x] ได้แต้มทันทีตามยอดบิล แสดงยอดแต้มสะสมปัจจุบันให้เห็นทันที (1 แต้ม/25 บาท ปัดลง — `lib/points.ts`)
- [x] เบอร์เดิมสมัครซ้ำ = เข้าบัญชีเดิม ไม่สร้างซ้ำ (เบอร์ถูก normalize เป็นตัวเลขล้วนก่อนเทียบ unique)

### F23 — รูปภาพที่ร้านอัปโหลดเอง (Phase 17a)
> เดิมช่องรูปเมนู/โลโก้/ปก รับได้แค่ **ลิงก์** ร้านจึงต้องไปหาที่ฝากรูปเองก่อน — เจ้าของร้านจริงทำไม่ได้

- [x] เลือกรูปจากเครื่อง/ถ่ายจากมือถือได้โดยตรงที่ฟอร์มเมนู (`/mobile-order/menu`) และตั้งค่าร้าน
      (`/mobile-order/settings` — โลโก้/ภาพปก) · ยังวางลิงก์ภายนอกได้เหมือนเดิม
- [x] รูปถูกย่อในเบราว์เซอร์ก่อนอัปโหลดเสมอ (ด้านยาวสุด 800px, JPEG q0.8) แล้วเก็บไบต์ลง `StoreAsset`
      ในฐานข้อมูล เสิร์ฟผ่าน `GET /api/assets/[id]`
      > **เก็บในฐานโดยตั้งใจ** — VPS รัน blue/green คนละคอนเทนเนอร์และไม่มี volume ไฟล์ที่เขียนลงดิสก์
      > จะหายทุกรอบ deploy · object storage ต้องสมัครบริการ + credential ใหม่ซึ่งเกินความจำเป็นของขนาดนี้
- [x] **ชนิดไฟล์ตรวจจากไบต์จริง ไม่ใช่ `Content-Type` ที่เบราว์เซอร์ส่งมา** — รับเฉพาะ JPEG/PNG/WebP
      และ **ไม่รับ SVG** (ฝัง `<script>` ได้ = XSS จากโดเมนเดียวกับแอป) · เพดาน 300KB ต่อไฟล์
- [x] รูปเก่าถูกลบในทรานแซคชันเดียวกับการบันทึกที่แทนที่มัน (บันทึกเมนู/ลบเมนู/บันทึกตั้งค่าร้าน)
      · รูปที่อัปแล้วเปลี่ยนใจก่อนกดบันทึก ถูกลบทันทีจากฝั่ง client (ลบได้เฉพาะรูปที่เพิ่งอัปในรอบนั้น)
- [x] `/api/assets/[id]` เป็น public (หน้าเมนูฝั่งลูกค้าไม่มี session) · แคช `immutable` 1 ปีได้ปลอดภัย
      เพราะ id ผูกกับไฟล์ตัวนั้นตลอดชีวิต · การค้นด้วย id ข้ามร้านอยู่ใน `lib/store-resolve.ts` ตามกติกาข้อ 5
- [x] ร้านหนึ่งลบรูปของอีกร้านไม่ได้ (เทสใน `tenant-isolation` + `assets.test.ts`)

### F24 — วันที่บนหน้าขาย + เลือกวันปิดรอบ (Phase 19)
> เจ้าของระบบพบว่าหน้าขายไม่บอกว่าวันนี้วันอะไร และเมื่อลืมปิดรอบ วันถัดมาปิดรอบของเมื่อวานไม่ได้เลย (ระบบยึด "วันนี้" ตายตัว)

- [x] `/pos` และ `/mobile-order/pos` แสดงวันที่ขาย (วันทางธุรกิจ เวลาไทย จัดรูปแบบฝั่ง server — `formatBusinessDate`) บนหัวจอ
- [x] `/pos/closing?date=YYYY-MM-DD` เลือกวันปิดรอบได้ — ค่าเริ่มต้นวันนี้ · **ห้ามอนาคต** (`parseBusinessDayKey` ปฏิเสธทั้งรูปแบบผิด/วันที่ไม่มีจริง/อนาคต)
      · ยอดทุกช่องคำนวณจาก `businessDayRange(วันที่เลือก)` · บันทึก `closingDate` ตามที่เลือก · unique `(storeId, cashierId, closingDate)` ยังเป็นด่านจริง
- [x] ปิดรอบย้อนหลังแล้ว void บิลของวันนั้นถูกปฏิเสธเหมือนเดิม (`voidSale` เช็ค `CashierClosing` ตามวันของบิลอยู่แล้ว — ไม่ต้องแก้)
- [x] ประวัติการปิดยอดคลิกวันที่เพื่อเปิดรอบนั้นดูได้ · ป้าย "(ย้อนหลัง)" บนหัวหน้าเมื่อไม่ใช่วันนี้
- [x] เทส `closing.test.ts` +4 (นับเฉพาะบิลของวันที่เลือก · ปิดคนละวันได้แต่วันเดิมซ้ำไม่ได้ · อนาคต/รูปแบบผิดถูกปฏิเสธ · void หลังปิดรอบถูกปฏิเสธ) · `day.test.ts` +3

### F25 — KDS รายรายการ + ประเภทครัว (Phase 19)
> เดิม KDS กด "เริ่มปรุง/เสร็จ/เสิร์ฟ" ได้ทั้งใบเท่านั้น ทั้งที่ action รายรายการมีอยู่แล้ว (F13) · ครัวที่มีหลายส่วน (ทอด/ผัด/บาร์น้ำ) ต้องดูจอเดียวปนกัน

- [x] แต่ละบรรทัดบน KDS มีปุ่มของตัวเอง: รอครัวรับ → [เริ่ม] [ยกเลิก] · กำลังปรุง → [เสร็จ] · พร้อมเสิร์ฟ → [เสิร์ฟ] ผ่าน `startCookingItem`/`markItemReady`/`markItemServed`/`cancelOrderItem`
      (conditional update เดิม กติกาข้อ 7) · ปุ่ม "ทั้งใบ" ยังอยู่ท้ายการ์ดเมื่อมี > 1 บรรทัดในคอลัมน์นั้น
- [x] ยกเลิกจาก KDS ต้องกรอกเหตุผล และ**ใช้สิทธิ์ `MO_TABLES:DELETE`** (ตัวเดียวกับหน้าโต๊ะ กติกาข้อ 11) — หน้า KDS ส่ง `canCancel` จาก `granted.MO_TABLES` · ยกเลิกได้เฉพาะ `AWAITING_KITCHEN` (spec §3 เดิม)
- [x] รายการที่ถูกยกเลิกของออร์เดอร์ที่ยังมีของค้าง แสดงขีดฆ่าพร้อมเหตุผลในคอลัมน์ "ออร์เดอร์ใหม่" (ครัวรู้ว่าไม่ต้องทำ) · SERVED ไม่แสดง · ออร์เดอร์ที่จบทั้งใบหายจากจอ
- [x] `KitchenStation` ต่อร้าน (CRUD ในการ์ด "ประเภทครัว" ใต้ตารางเมนู `/mobile-order/menu` สิทธิ์ `MO_MENU` · ชื่อ unique ต่อร้าน · ลบแล้วเมนูกลับเป็น "ไม่ระบุครัว")
      · ฟอร์มเมนูเลือกประเภทครัว (**FK จากฟอร์มถูกเช็คว่าเป็นของร้าน** — กติกาข้อ 5 · เทสใน tenant-isolation)
- [x] KDS มีแท็บ "ทุกครัว / <station> … / ไม่ระบุครัว" ผ่าน `?station=` — จอทอด/จอบาร์น้ำเปิดค้างคนละแท็บได้ · ป้าย station ต่อบรรทัดเมื่อดูทุกครัว
- [x] ทิกเก็ต PDF และ ESC/POS จัดกลุ่มบรรทัดตาม station ด้วย **`lib/ticket-lines.ts` ที่เดียว** (`groupByStation` · ไม่ระบุครัวอยู่ท้าย · ทุกบรรทัดไม่ระบุ = พิมพ์แบบเดิมไม่มีหัวกลุ่ม)
      · `OrderLine` (lib/order-lines.ts) พก station มาตั้งแต่ตอนสั่ง ทิกเก็ตหลัง commit จึงจัดกลุ่มได้ทันที
- [x] จอขายพนักงาน `/mobile-order/pos` มีชิปกรองตาม station · ลูกค้าไม่เห็น station (ตัดสินใจ 2026-09-22)
- [x] คัดลอกเมนูข้ามสาขา (`lib/menu-copy.ts`) พา station ไปด้วย — ปลายทางที่มีชื่อเดียวกันใช้แถวเดิม · ร้านใหม่ได้ station ตัวอย่าง "ของผัด"/"บาร์น้ำ" ผูกกับเมนูตัวอย่าง
- [x] migration `20260922090000_add_kitchen_station_and_kds_prefs` additive ล้วน · `KitchenStation` อยู่ใน `STORE_SCOPED_MODELS`
- [x] เทส `kitchen-station.test.ts` 8 เคส · `ticket-lines.test.ts` 5 · `kitchen-display.test.tsx` 7 · tenant-isolation +3 (query 1 · action 2 · FK 1)

### F26 — เตือนออร์เดอร์ใหม่บน KDS + พิมพ์ทิกเก็ตอัตโนมัติ (Phase 19)
> ครัวไม่รู้ว่ามีออร์เดอร์เข้าถ้าไม่จ้องจอ · เส้นทาง PDF ต้องกดปุ่ม "ทิกเก็ต" เองทุกใบ

- [x] `StoreSettings.kitchenAlertSound` (default true) / `kitchenAutoPrint` (default false) — สวิตช์ในการ์ดจอครัวของ `/mobile-order/settings` (แสดงเมื่อ `hasKDS`)
- [x] KDS เทียบชุด orderId ที่มีของ "รอครัวรับ" ระหว่างรอบ refresh (SSE/polling เดิม) → ออร์เดอร์ที่ไม่เคยเห็นตั้งแต่เปิดหน้า = toast "ออร์เดอร์ใหม่ — โต๊ะ X" เสมอ
      + เสียง 2 จังหวะจาก Web Audio เมื่อร้านเปิดเสียงและเครื่องนั้นกด "เปิดเสียงเตือน" แล้ว (`localStorage["kds-sound"]`)
      > **ข้อจำกัดเบราว์เซอร์**: เล่นเสียงไม่ได้จนกว่าผู้ใช้จะโต้ตอบกับหน้า → ต้องกดเปิดครั้งแรกบนแต่ละเครื่อง · เปิดแท็บใหม่โดยไม่แตะหน้าเลย เสียงรอบแรกอาจเงียบ toast ยังขึ้น
- [x] `kitchenAutoPrint` เปิด → KDS (มุมมอง "ทุกครัว" เท่านั้น กันพิมพ์ซ้ำจากหลายแท็บ) เอาออร์เดอร์ใหม่ที่ `printedAt = null` เข้าคิว `components/auto-print.tsx`
      → โหลด `/tickets/[id]?auto=1&embed=1` ใน iframe ซ่อนทีละใบ → หน้าทิกเก็ตเรียก `print()` + `markTicketPrinted` เหมือนเดิม → `postMessage` หลัง `afterprint` ปล่อยใบถัดไป (timeout 30 วิ)
      > **ยังต้องกด "พิมพ์" ในกล่องของเบราว์เซอร์ 1 ครั้งต่อใบ** — ออกเงียบ ๆ ได้เมื่อรัน Chrome ด้วย `--kiosk-printing` (ตั้งเครื่องพิมพ์เริ่มต้นไว้) ·
      > ใช้ iframe ไม่ใช่ `window.open()` เพราะ popup ที่ไม่ได้มาจากการคลิกถูกบล็อก · ร้านที่ตั้ง `KITCHEN_PRINTER_HOST` พิมพ์จาก server ตอน commit อยู่แล้ว (`printedAt` ไม่ null) จึงไม่เข้าคิวนี้
- [x] ของค้างเก่าตอนเปิดหน้าไม่เตือน/ไม่พิมพ์รัว · แต่ละ orderId เตือน/พิมพ์ครั้งเดียวต่อการเปิดหน้า · ทำงานเฉพาะบนหน้า KDS ที่เปิดค้างไว้ (ไม่มี push ตอนไม่ได้เปิดหน้า)

### F27 — ตัวเลือกร้านนวด: พนักงานนวด + โปรแกรมนวด + ห้องนวด (Phase 20a)
> เจ้าของสั่ง 2026-09-22: ระบบต้องใช้กับร้านนวดได้ **โดยใช้ร่วมกับของเดิม** (ร้านนวดมีทั้งโปรแกรมนวดและอาหาร/เครื่องดื่ม ทั้งห้องนวดและโต๊ะ) —
> จึงเป็น "สวิตช์เปิดเพิ่ม" (`StoreSettings.spaEnabled`) ไม่ใช่โหมดสลับ · ร้านอาหารเดิมไม่เห็นความเปลี่ยนแปลงใด ๆ

- [x] `StoreSettings.spaEnabled` (สวิตช์ในตั้งค่าร้าน OWNER + ติ๊กได้ตอน onboarding) — เปิดแล้ว "เพิ่ม" กลุ่มเมนู "ร้านนวด" ในแถบข้าง · ตัวเลือกชนิดเมนู/ชนิดโต๊ะในฟอร์ม
      · ปิดแล้วข้อมูลไม่หาย แค่ซ่อนเมนู
- [x] **`Therapist`** ต่อร้าน (§2) — หน้า `/spa/therapists` CRUD + รูป + ทักษะ + เปิด/ปิดใช้งาน + ป้าย "ว่าง/กำลังนวด" (จากบรรทัดบริการสถานะ COOKING ใน session ที่ยังเปิด)
      · resource **`SPA_THERAPISTS`** (+ `SPA_BOOKINGS` จองไว้ให้ 20b) · migration backfill ให้บทบาทเดิม (ตาม MO_MENU / MO_TABLES)
- [x] **`MenuItem.itemType = FOOD | SERVICE`** + `durationMinutes` (บังคับเมื่อ SERVICE · 5–600 นาที) — ฟอร์มเมนูมีปุ่ม "อาหาร / โปรแกรมนวด" (โผล่เมื่อ `spaEnabled`)
      · ประเภทครัวของ Phase 19 ใช้เป็น "ประเภทบริการ" ของโปรแกรม · หน้าลูกค้าแสดง "· 60 นาที"
- [x] **`Table.kind = TABLE | ROOM`** + `stationId` (ประเภทห้อง — ตาราง KitchenStation เดียวกัน · **FK จากฟอร์มเช็คว่าเป็นของร้าน**) — จัดการโต๊ะเลือก "โต๊ะอาหาร / ห้องนวด" ·
      ผังโต๊ะแยกกลุ่ม "ห้องนวด" / "โต๊ะ" เมื่อร้านมีห้อง · QR/เปิด session/ปิดบิล ใช้เส้นทางเดิมทั้งหมด
- [x] **ขายโปรแกรมนวดจากจอขาย** — บรรทัด SERVICE **ต้องเลือกพนักงานนวด** (`buildOrderLines({ requireTherapistForService })` · ปฏิเสธพนักงานของร้านอื่น/ปิดใช้งาน/ทักษะไม่ตรง ·
      อาหารระบุพนักงานไม่ได้) · dialog เลือกพนักงานกรองตามทักษะ + ป้าย "(ไม่ว่าง)" · `MobileOrderItem.therapistId` ถูกเขียนตอนสั่ง · ลูกค้าสั่งโปรแกรมผ่าน QR ได้โดยยังไม่มีพนักงาน
- [x] **โปรแกรมนวดไม่เข้าครัว** — `listKitchenTickets`/`getKitchenTicket`/ทิกเก็ต ESC-POS กรองเฉพาะ `FOOD` · หน้าห้อง (table-detail) มีปุ่ม **เริ่มนวด** (`startServiceItem`
      AWAITING_KITCHEN→COOKING ต้องมีพนักงานก่อน) และ **นวดเสร็จแล้ว** (`markItemServed` ข้าม READY ได้แม้ร้านเปิด KDS) + select **มอบหมาย/เปลี่ยนพนักงาน** (`assignOrderItemTherapist`
      conditional update เฉพาะ AWAITING_KITCHEN/COOKING · ทักษะต้องตรง) · สิทธิ์ `MO_TABLES:EDIT` หรือ `SPA_BOOKINGS:EDIT`
- [x] **ปิดบิลเส้นทางเดิม** — `SaleItem.therapistId` snapshot ตอน `closeSessionWithPayment` · ใบเสร็จ/ประวัติแสดง "· พนง. 001 นิด" · ไม่มีตารางบิลใหม่ (กติกาข้อ 8)
- [x] onboarding ติ๊ก "ร้านนวด/สปา" → `spaEnabled` + (เมื่อใส่ตัวอย่าง) ประเภทบริการ นวดไทย/นวดเท้า · โปรแกรม 3 · ห้อง 3/1, 5/1 · พนักงาน 001, 002
- [x] migration 3 ไฟล์ `20260922120000_add_spa_resources` (ADD VALUE แยกไฟล์) → `20260922120100_add_spa_option_and_therapist` (additive) → `20260922120200_backfill_spa_permissions`
      · `Therapist` อยู่ใน `STORE_SCOPED_MODELS` · ไม่มี env ใหม่
- [x] เทส `spa-therapist.test.ts` 10 เคส · tenant-isolation +2 query · +5 action · +1 FK ข้ามร้าน (therapist ในตะกร้า / ทักษะ / ประเภทห้อง)
- [x] **20b** กะ (`TherapistShift`) + จองล่วงหน้า (`Booking` · advisory lock กันซ้อนต่อพนักงาน/ห้อง + buffer นาที) + `/spa/bookings` ตารางเวลา + `/spa/board` กระดานว่าง/ไม่ว่าง + เช็กอินเปิด session/ออร์เดอร์
- [x] **20c** รายงานต่อพนักงานนวด (ยอด/จำนวน/นาที) จาก `SaleItem.therapistId` + ประวัติในหน้าพนักงาน — ดู F29

### F29 — รายงานต่อพนักงานนวด (Phase 20c)
> ค่ามือยังไม่คิดในระบบ (ตัดสินใจ 2026-09-22) — รายงานนี้ให้ตัวเลขดิบไปคำนวณเอง

- [x] `getTherapistSalesReport(storeId, { from, to })` — ต่อคน: ยอดบริการ · จำนวนครั้ง (Σ quantity) · จำนวนบิล · นาทีรวม (Σ quantity × `MenuItem.durationMinutes`)
      · อ่านจาก **`SaleItem.therapistId` ของบิล `COMPLETED` เท่านั้น** (บิล void หายเอง) · ไม่รวมอาหารในบิลเดียวกันและไม่รวมค่าบริการท้ายบิล
      · พนักงานที่ไม่มีงานในช่วงนั้นยังมีแถวยอด 0 · ช่วงวันตัดตามเวลาไทย ปลายช่วงนับทั้งวัน · raw SQL กรอง `storeId` เอง
- [x] `/spa/reports?from=&to=` — การ์ดสรุป + ตารางจัดอันดับตามยอด (ค่าเริ่มต้น 30 วันล่าสุด · ห้ามอนาคต · `resolveDayRange()` ใน `lib/day.ts` ปัด/สลับค่าให้เอง)
      · สิทธิ์ `SPA_THERAPISTS` **หรือ** `REPORTS` (ตัดสินใจ 2026-09-23) · ไม่มี query ข้ามร้านใหม่
- [x] `/spa/therapists/[therapistId]?from=&to=` — ประวัติรายคน (เลขบิล · โปรแกรม · ห้อง · นาที · ยอด ล่าสุด 200 บรรทัด) · ปุ่ม "ประวัติ" ในตารางพนักงาน
      · id จาก URL อ่านใต้ร้านนี้เท่านั้น (`getTherapistById` → 404 เมื่อเป็นของร้านอื่น)
- [x] เทส `therapist-report.test.ts` 6 · `day.test.ts` +1 · tenant-isolation +3 query

### F28 — กะพนักงานนวด + จองล่วงหน้า + กระดานว่าง/ไม่ว่าง (Phase 20b)
> เจ้าของสั่ง 2026-09-22 ข้อ (5)(6): "จัดการว่าง/ไม่ว่าง ช่วงวันเวลา รายการนวด/นาที ห้อง และจองล่วงหน้าได้" + "รู้ว่าใครว่าง/ไม่ว่าง"
> · ตัดสินใจ 2026-09-23: กะเก็บ**รายวัน**พร้อมปุ่มคัดลอกทั้งสัปดาห์ · **พนักงานบังคับตั้งแต่ตอนจอง ห้องเลือกทีหลังตอนเช็กอินได้**

- [x] **`TherapistShift`** (§2) — หน้า `/spa/shifts` ตารางสัปดาห์ (แถว = พนักงาน · คอลัมน์ = 7 วัน) ตั้งเวลาเข้า–ออก/วันหยุด/ล้างกะ
      + ปุ่ม "คัดลอกไปทั้งสัปดาห์" ต่อวัน (เขียนทับวันปลายทางทั้งวัน ไม่ใช่รวมกัน) · สิทธิ์ `SPA_THERAPISTS:EDIT` (กะเป็นข้อมูลของพนักงาน)
- [x] **`Booking`** (§2) — หน้า `/spa/bookings` ตารางรายวัน `?date=YYYY-MM-DD` (จองล่วงหน้าได้ จึงยอมวันอนาคต — `parseDayKey` ไม่ใช่ `parseBusinessDayKey`)
      · กดช่องว่างของพนักงานเพื่อจองเวลานั้น · ฟอร์มกรองพนักงานตามทักษะและติดป้าย "(คิวชน)/(นอกกะ)" · ตารางรายการทั้งวันด้านล่าง
- [x] **กันจองซ้อนแบบ concurrent** — `assertSlotFree()` ใน `lib/booking.ts` จับ `pg_advisory_xact_lock(720_003, hashtext(therapistId))`
      แล้ว `(720_004, hashtext(tableId))` **ตามลำดับคงที่เสมอ** (สลับลำดับ = deadlock) ในทรานแซคชันเดียวกับการเขียน
      · ชนกันเมื่อช่วงเวลาซ้อนกันหลังขยายด้วย `bookingBufferMinutes` ทั้งสองข้าง · เทสยิงพร้อมกัน 10 คำขอ ผ่าน 1
- [x] **ความเข้ากัน** — โปรแกรมต้องเป็น SERVICE ที่ตั้งระยะเวลาแล้ว · พนักงานต้องมีทักษะตรง `MenuItem.stationId` · ห้องต้อง `kind = ROOM`
      ไม่ถูกรวม และประเภทห้องต้องตรงกับประเภทบริการ (ห้องไม่ระบุประเภท = ใช้ได้ทุกโปรแกรม) — **FK จากฟอร์มเช็คเองทุกตัว** (กติกาข้อ 5)
- [x] **กะคุมการจอง** — มีแถวกะแล้ว: หยุด/นอกเวลากะ จองไม่ได้ · **ไม่มีแถว = จองได้** (ร้านที่ยังไม่เริ่มตั้งกะต้องใช้งานได้ตามปกติ)
- [x] **เช็กอิน** (`checkInBooking`) — `SPA_BOOKINGS:ADD` + **`requireSellingStore()`** (ขายใหม่ · กติกาข้อ 5) → conditional update
      `status: BOOKED` ก่อนทำอย่างอื่น (กดพร้อมกันได้ออร์เดอร์ใบเดียว · เทส 5 คำขอพร้อมกัน) → `openOrReuseSession` + `buildOrderLines`
      ตัวเดียวกับจอขาย → `MobileOrder` ปกติ → **ปิดบิลเส้นทางเดิมทั้งหมด**
- [x] **สถานะเดินตามงานจริง** — "เริ่มนวด" (`startServiceItem`) → IN_SERVICE · "นวดเสร็จ" (`markItemServed`) → DONE ·
      ปิดบิล (`closeSessionWithPayment`) ปิดคิวที่ยังค้างของ session นั้นเป็น DONE ในทรานแซคชันเดียวกัน (กระดานไม่ค้าง)
- [x] **`/spa/board` กระดานสด** — พนักงานแต่ละคน: กำลังนวด (ห้อง + ถึงกี่โมง) / ว่าง / ยังไม่เข้ากะ / เลิกกะแล้ว / หยุด / ยังไม่ตั้งกะ
      + คิวถัดไป · การ์ดห้องนวด (ใครใช้อยู่ถึงกี่โมง · คิวถัดไป) · **คำนวณสดทั้งหมด ไม่มีตารางสถานะให้ค้าง** · SSE topic `bookings` + polling สำรอง
- [x] **เตือนคิวใกล้ถึงเวลา** — `listUpcomingBookings()` (ก่อนถึงเวลา 15 นาที ถึงเลยเวลา 3 ชม. และยังไม่เช็กอิน) ขึ้นบน
      `/mobile-order/notifications` และรวมใน badge ของ sidebar — คำนวณสดเหมือนใบ "รอธนาคารยืนยัน" จึงหายเองเมื่อเช็กอิน/ยกเลิก ไม่มีปุ่มรับทราบ
- [x] เทส `booking.test.ts` 12 · `therapist-shift.test.ts` 4 · tenant-isolation +6 query +6 action (651 ทั้งชุด)
- [x] **(2026-10-08) ปุ่มสถานะบนตารางจอง** — แถวคิว/กล่องรายละเอียดมีปุ่ม เช็กอิน → เริ่มนวด → เสร็จแล้ว (`startBookingService`/`finishBookingService` · `SPA_BOOKINGS:EDIT`)
      เดินทั้ง `Booking` และบรรทัดบริการในบิลในทรานแซคชันเดียว · conditional update ทั้งคู่ (กติกาข้อ 7) · บรรทัดหาจาก session + พนักงาน + โปรแกรม
- [x] **(2026-10-08) ทิกเก็ตจัดห้อง/จัดคนนวด** `/tickets/booking/[bookingId]` (`getBookingTicket` · ออกได้เฉพาะคิวที่เช็กอินแล้ว) — เช็กอินแล้วกล่องไม่ปิด ขึ้นปุ่ม "พิมพ์ทิกเก็ต"
- [x] **(2026-10-08) กระดานตรงกับตารางจอง + เลือกวันได้** — `getSpaBoard(storeId, { dayKey, now })` คิดสถานะจาก `Booking.status` เป็นหลัก:
      พนักงาน กำลังนวด (IN_SERVICE · ป้ายเกินเวลา) / รอเริ่มนวด (CHECKED_IN) / walk-in (รายการกำลังทำในบิลที่**เปิดวันนี้**เท่านั้น) / ตามกะ ·
      ห้อง กำลังนวด / รอเริ่มนวด / มีบิลเปิด (นวดเสร็จรอปิดบิล · บิลค้างจากวันก่อน) / ถึงเวลาแต่ยังไม่เช็กอิน / ว่าง · คิวที่ยังไม่ระบุห้องแยกกล่อง ·
      `?date=` วันอื่นไม่มีสถานะสด แสดงกะ + คิวของวันนั้น · เดิมห้องดูแค่ช่วงเวลาจอง (ขึ้นใช้งานทั้งที่ลูกค้ายังไม่มา / ว่างทั้งที่นวดเลยเวลา)
      และพนักงานติด "กำลังนวด" ข้ามวันจากบิลที่ลืมปิด · เทส `spa-board.test.ts` 9 · tenant-isolation +2 query +2 action

### F30 — เอกสารคลัง รับ/เบิก/ปรับ แบบ Header + Detail (Phase 21a · ใบรับหลายรอบ 21d)
- ใบรับสินค้า (ผู้ขาย · เลขอ้างอิง · ราคาทุนต่อบรรทัดไม่บังคับ) · ใบเบิก (**ชื่อผู้เบิกบังคับ**) · ใบปรับ (กรอกยอดที่นับได้ ระบบคิดส่วนต่าง · เหตุผลบังคับ)
- ใบเบิก/ใบปรับบันทึกแล้วมีผลทันที · ทั้งใบอยู่ในทรานแซคชันเดียว — **บรรทัดใดของไม่พอ = ไม่บันทึกทั้งใบ** · เบิกพร้อมกัน 10 ใบจากสต็อก 8 ผ่าน 4 (กติกาข้อ 4)
- **ใบรับ (21d)**: บันทึกเป็น "ร่าง" (ไม่แตะสต็อก) หรือ "บันทึกและรับครบทันที" · ยังค้างรับ = แก้ไขได้ (บรรทัดที่รับแล้วลบ/เปลี่ยนสินค้าไม่ได้ · จำนวนสั่ง ≥ รับ + ยกเลิก)
  · กด "รับสินค้า" ได้หลายรอบ แต่ละรอบมีวันที่รับ + เลขใบส่งของ · **รับเกินยอดค้างไม่ได้** (ได้ของเกินให้แก้จำนวนสั่งก่อน) · กดรับพร้อมกันไม่รับเกิน (ล็อกหัวใบ)
  · ของขาด: "ยกเลิกยอดค้าง" รายบรรทัด (บางส่วน/ทั้งหมด + เหตุผล) หรือ "ปิดใบ" (ยกเลิกยอดค้างทุกบรรทัด) · "คืนยอดค้าง" ได้ตราบที่ใบยังไม่ถูกยกเลิก (ผู้ขายกลับมาส่ง)
  · แก้/รับ/ยกเลิกยอดค้าง/ปิดใบ = `STOCK_IN:ADD` · ยกเลิกรอบรับ/ยกเลิกทั้งใบ = `STOCK_IN:DELETE`
- ใบเบิก/ใบปรับแก้ไม่ได้ ยกเลิกได้ (สิทธิ์ DELETE ของ resource นั้น) = สร้างรายการชดเชยทุกบรรทัด · ยกเลิกใบรับ = ยกเลิกทุกรอบที่รับแล้ว · ของถูกขาย/เบิกไปแล้วจนไม่พอ = ปฏิเสธ
- ใบปรับต้องมี `STOCK_ADJUST` — มีแค่สิทธิ์รับ/เบิกปรับยอดไม่ได้
- `/stock-in` `/stock-out` เดิม redirect ไป `/stock/receipts` `/stock/issues` · ประวัติ ledger เดิมอยู่ครบ

### F31 — ขายสินค้าในสต็อกจากหน้าขายอาหาร (Phase 21b)
- หมวดหมู่มีสวิตช์ "ขายที่หน้าขายอาหาร" (`Category.sellableAtPos` ค่าเริ่มต้นปิด) · จอขายอาหารมีแท็บ "สินค้า" เฉพาะหมวดที่เปิด (ค้น/สแกน SKU ได้)
- **server ตรวจหมวดทุกครั้ง** (`buildProductLines`) · สินค้าร้านอื่นขายไม่ได้ · ลูกค้าสแกน QR ส่งสินค้าไม่ได้ (schema แยก)
- กลับบ้าน: ตัดสต็อกใน tx เดียวกับบิล · บิลมีแต่สินค้า = ไม่มีออร์เดอร์ครัว · void คืนสต็อก
- เข้าโต๊ะ: **ตัดสต็อกตอนส่งรายการ** (ของหยิบให้ลูกค้าแล้ว) · บรรทัดสินค้าเป็น SERVED ไม่ขึ้น KDS/ทิกเก็ต · ยกเลิกรายการ/ยกเลิกโต๊ะคืนสต็อก ·
  ปิดบิลคัดลง `SaleItem(kind PRODUCT, productId)` ไม่ตัดซ้ำ · void บิลคืนสต็อก
- ปิดเมนู "ขายหน้าร้าน (POS)" — `/pos` redirect ไปจอขายอาหาร · `/pos/history` `/pos/closing` ยังใช้ร่วมทุกช่องทาง

### F32 — รายงานขายตัดสต็อกรายวัน (Phase 21c)
- `/reports/stock-sales?from=&to=` — สรุปทั้งช่วงต่อสินค้า + รายวัน: ขาย (สุทธิหักคืน) · ยอดขาย (บาท) · รับ · เบิก · ปรับ · อื่น ๆ (ก่อนมีเอกสาร) + CSV
- จำนวนนับจาก ledger ตามวันที่ตัดสต็อก · ยอดเงินจากบิลที่ปิดแล้วตามวันออกบิล (โต๊ะที่ข้ามเที่ยงคืนอาจตกคนละวัน)

### F33 — รายงานสินค้าใกล้หมด/ต้องสั่งซื้อ (Phase 21c)
- `/reports/reorder` — สินค้าคงเหลือ ≤ จุดสั่งซื้อ: ขายเฉลี่ย 30 วัน · อยู่ได้อีกกี่วัน · **จำนวนแนะนำ** · ผู้ขาย/ทุนจากใบรับล่าสุดที่ไม่ถูกยกเลิก · ประมาณการ
- สูตร `lib/reorder.ts`: มียอดขาย → จุดสั่งซื้อ + ceil(เฉลี่ย × 14) − คงเหลือ · ไม่มียอดขาย → 2 × จุดสั่งซื้อ − คงเหลือ · อย่างน้อย 1
- พิมพ์เป็นใบสั่งซื้อร่างได้ · ปุ่ม "สร้างใบรับสินค้าจากรายการนี้" เติมบรรทัดตามจำนวนแนะนำ (แก้ได้ก่อนบันทึก)

### F34 — ผู้ช่วย AI: ถามวิธีใช้งาน (Phase 22 · ยังไม่ทำ)
- หน้า `/assistant` เฉพาะเจ้าของร้าน/พนักงานที่ล็อกอิน · **ฝั่งลูกค้า (`/order/*`) ไม่มีทางเข้าใด ๆ**
- ถามเป็นภาษาไทยแล้วตอบจากคู่มือในระบบ (`lib/guide-content.ts`) พร้อมลิงก์ไปหัวข้อใน `/guide`
- คู่มือไม่มีเรื่องที่ถาม → ตอบว่าไม่พบในคู่มือ ห้ามเดาขั้นตอนหรือชื่อปุ่ม

### F35 — ผู้ช่วย AI: สรุปประจำวัน (Phase 22 · ยังไม่ทำ)
- ถาม "สรุปวันนี้" หรือระบุวันย้อนหลัง → ยอดขาย (แยกอาหาร/นวด/สินค้า และช่องทางชำระ) · บิลที่ยกเลิกพร้อมเหตุผล ·
  การปิดรอบ (ใครยังไม่ปิด · ส่วนต่าง) · บิลรอธนาคารยืนยัน · สินค้าใกล้หมด
- **ตัวเลขทุกตัวต้องมาจาก query ของระบบ** และตรงกับหน้า `/reports` · `/pos/closing` · LLM ห้ามคำนวณยอดเอง
- เรื่องที่ถามได้แยกตามสิทธิ์ของผู้ถาม (ตารางใน §8 Phase 22) · ผู้มีแค่ `POS_CLOSING:VIEW` เห็นเฉพาะยอดของตัวเอง
- ส่วนที่ผู้ถามไม่มีสิทธิ์หรือร้านปิดโมดูล ต้องบอกว่าไม่มีสิทธิ์/ไม่ได้เปิดใช้ **ห้ามแสดงเป็น 0**
- "บิลรอธนาคารยืนยัน" และ "สินค้าใกล้หมด" เป็นสถานะปัจจุบัน — ถามย้อนหลังต้องระบุว่าเป็นค่า ณ ตอนนี้

---

## 6. Routes / UI (POS)

### `/pos` — หน้าขายหลัก (Cashier Screen)
- **ค้นหาสินค้า**: พิมพ์ชื่อหรือ SKU (ช่องค้นหารองรับ barcode scanner แบบ keyboard-wedge ได้ทันทีเพราะพิมพ์เป็น
  ข้อความเหมือนคีย์บอร์ด — กด Enter เพื่อเพิ่มลงตะกร้า)
- **ตะกร้า (cart)**: แสดงรายการที่เลือก, ปรับจำนวน/ลบรายการ, ใส่ส่วนลดท้ายบิล, สรุปยอดรวม
  - เตือนทันทีฝั่ง client ถ้าจำนวนในตะกร้า > สต็อกคงเหลือ (UX เท่านั้น — server ตรวจซ้ำเสมอเป็น source of truth)
- **ปุ่มชำระเงิน** → dialog เลือกวิธีชำระ (CASH/TRANSFER/QR), กรอกจำนวนเงินรับ (ถ้า CASH) → คำนวณเงินทอน
  real-time → ยืนยัน → เรียก server action checkout
- **หลังชำระสำเร็จ**: แสดงใบเสร็จบนหน้าจอ (เลขบิล, รายการ, ยอดรวม, ส่วนลด, วิธีชำระ, เงินทอน, พนักงานขาย, เวลา)
  พร้อมปุ่ม "พิมพ์ใบเสร็จ" (ใช้ print CSS + `window.print()` — พิมพ์จริงหรือ save เป็น PDF ผ่าน browser ได้เลย
  ไม่ต้องเชื่อมเครื่องพิมพ์เฉพาะทาง) และปุ่ม "เริ่มบิลใหม่"

### `/pos/history` — ประวัติการขาย
- ตารางบิลทั้งหมด พร้อมค้นหา/กรองตามช่วงวันที่และสถานะ (COMPLETED/VOIDED)
- ดูรายละเอียดบิล (รายการสินค้า, ยอด, วิธีชำระ, พนักงานขาย)
- [x] ปุ่ม **พิมพ์ใบเสร็จซ้ำ** ในกล่องรายละเอียด (2026-10-02 — กรณีเครื่องพิมพ์มีปัญหาตอนปิดบิล) · ใบที่พิมพ์ซ้ำมีป้าย **"สำเนา"** + เวลาที่พิมพ์ซ้ำ
  · บิลที่ void แล้วขึ้น "บิลนี้ยกเลิกแล้ว" · บิล Mobile Order แยกบรรทัดค่าบริการ · **ไม่บันทึกประวัติการพิมพ์ลงฐาน** (เจ้าของเลือก) · ใช้สิทธิ์ `POS_HISTORY:VIEW` เดิม
- ปุ่ม **Void** — แสดงเฉพาะบิลที่ขายวันนี้และยังไม่ถูก void (ปิดปุ่มอัตโนมัติเมื่อข้ามวัน)

### `/categories` — จัดการหมวดหมู่สินค้า
- ตาราง list หมวดหมู่ทั้งหมด พร้อมจำนวนสินค้าที่ผูกอยู่ในแต่ละหมวด
- ฟอร์มเพิ่ม/แก้ไขชื่อหมวดหมู่ (dialog), ปุ่มลบพร้อมยืนยัน (ปิดปุ่มลบถ้ามีสินค้าผูกอยู่)

### `/pos/closing` — ปิดการขายประจำวัน
- **(Phase 19) เลือกวันปิดรอบได้** ผ่าน `?date=YYYY-MM-DD` (ตัวเลือกวันที่บนหัวหน้า · ค่าเริ่มต้นวันนี้ · ห้ามอนาคต · ค่าผิด = ถอยเป็นวันนี้)
  — ทุกตัวเลขด้านล่างคำนวณจากวันที่เลือก · ประวัติการปิดยอดคลิกวันที่เพื่อดูรอบนั้นได้
- แสดงสรุปยอดขายของวันที่เลือกของแคชเชียร์ปัจจุบัน (session user) แบบ real-time: ยอดรวม, แยกตามวิธีชำระเงิน, จำนวนบิล,
  จำนวนบิล voided
- ช่องกรอกเงินสดที่นับได้จริง → คำนวณส่วนต่างทันที → ปุ่ม "ยืนยันปิดยอด"
- ถ้าปิดยอดของวันที่เลือกไปแล้ว หน้าจะแสดงผลการปิดยอดเดิม (read-only) แทนฟอร์ม พร้อมลิงก์ไปประวัติการปิดยอด
- ประวัติการปิดยอดย้อนหลัง (ต่อแคชเชียร์)

### `/roles` — จัดการบทบาทและสิทธิ์ (ต้องมีสิทธิ์ `USERS:EDIT`)
> ⛔ **นอกขอบเขต v1** — พิมพ์เขียวสำหรับเฟสถัดไป (ดู [§7 Out of Scope](#7-out-of-scope-v1))

- ตาราง list บทบาททั้งหมด พร้อมจำนวนผู้ใช้ที่ผูกอยู่ในแต่ละบทบาท
- หน้าแก้ไขบทบาท: ตาราง matrix (แถว = resource/หน้า, คอลัมน์ = View/Add/Edit/Delete) พร้อมปุ่มลัด "Full"/"Readonly"
  ต่อแถว — ช่องที่ไม่มีความหมายกับ resource นั้นถูก disable (ดูตารางใน [4. ระบบสิทธิ์ผู้ใช้](#4-ระบบสิทธิ์ผู้ใช้-better-auth--role-based-permission))
- บทบาทระบบ ("ผู้ดูแลระบบ") แก้ชื่อ/ลบไม่ได้ — ปุ่มเหล่านี้ถูกปิดใช้งานในหน้า UI

### Sidebar / Navigation
- เพิ่มเมนู **"ขายหน้าร้าน (POS)"** → `/pos` (ตำแหน่งเด่น เพราะเป็นหน้าที่ใช้งานบ่อยที่สุดในแต่ละวัน)
- เพิ่มเมนู **"ประวัติการขาย"** → `/pos/history`
- เพิ่มเมนู **"ปิดยอดประจำวัน"** → `/pos/closing`
- เพิ่มเมนู **"หมวดหมู่สินค้า"** → `/categories` (จัดกลุ่มไว้ใกล้เมนูสินค้า)
- ⛔ *(นอกขอบเขต v1)* เพิ่มเมนู **"บทบาทและสิทธิ์"** → `/roles` (แสดงเฉพาะผู้ที่มีสิทธิ์ `USERS:EDIT`)
- ⛔ *(นอกขอบเขต v1)* **ทุกเมนูแสดง/ซ่อนตามสิทธิ์ `VIEW` ของผู้ใช้ที่ login อยู่เสมอ** — resource ที่ไม่มีสิทธิ์ View
  จะไม่ปรากฏใน Sidebar เลย (ดู [4. ระบบสิทธิ์ผู้ใช้](#4-ระบบสิทธิ์ผู้ใช้-better-auth--role-based-permission))
  — **v1 แสดงทุกเมนูให้ผู้ใช้ที่ล็อกอินแล้วเท่ากันทุกคน**

### Auth
- ทุก route ผ่าน guard เดิม (proxy) เหมือนหน้าอื่นทั้งหมด — **v1 ตรวจแค่ว่าล็อกอินแล้วหรือยัง**
  ผู้ใช้ที่ผ่านด่านนี้เข้าได้ทุกหน้าเท่ากันทุกคน
- `cashierId` ผูกกับ session user ปัจจุบันโดยอัตโนมัติตอน checkout (ไม่ให้เลือกเอง)
- ⛔ *(นอกขอบเขต v1)* **บวกการตรวจสิทธิ์ `VIEW` ต่อ resource** ตามที่กำหนดในระบบ Role-Based Permission
  (ดูหัวข้อ 4) — ผู้ใช้แต่ละคนเข้าได้เฉพาะหน้าที่บทบาทของตนอนุญาต
- ⛔ *(นอกขอบเขต v1)* ปุ่มชำระเงิน (checkout) ต้องมีสิทธิ์ `POS:ADD`, ปุ่ม Void ต้องมีสิทธิ์ `POS_HISTORY:DELETE`,
  ปุ่มปิดยอดต้องมีสิทธิ์ `POS_CLOSING:ADD`

### หน้าสาธารณะ — แนะนำระบบ + คู่มือ (2026-10-02 · เจ้าของสั่ง)
- [x] `/welcome` landing page — จุดเด่น 12 ข้อ · 3 ขั้นตอนเริ่มใช้ · แพ็กเกจ **บอกแค่ขนาด S/M/L/XL ตามจำนวนโต๊ะ ไม่มีราคา** · ปุ่มทดลองใช้ฟรี/เข้าสู่ระบบ · อีเมลติดต่อ `mjdgroup2026@gmail.com`
- [x] `/guide` คู่มือการใช้งานหน้าเดียว + สารบัญ + FAQ · **ภาพประกอบจากระบบจริง** 40 ภาพที่ `public/guide-img/*.webp` (ถ่ายจากร้านตัวอย่างบนเครื่อง dev · UI เปลี่ยนมากให้ถ่ายใหม่แทนชื่อไฟล์เดิม)
- [x] เนื้อหาอยู่ที่ `lib/guide-content.ts` ที่เดียว · route group `app/(staff)/(public)/` ใช้ root layout ของ staff ร่วม (ไม่สร้าง root layout ที่สาม)
- [x] `proxy.ts`: `/welcome` `/guide` เป็น public · **คนที่ยังไม่ล็อกอินเข้า `/` → `/welcome`** (เดิม `/login`) · ล็อกอินอยู่เข้าแดชบอร์ดเหมือนเดิม
- [x] ลิงก์ "คู่มือการใช้งาน" ท้าย sidebar + เมนูผู้ใช้บน topbar (เปิดแท็บใหม่) · หน้า login/register มีลิงก์ไปทั้งสองหน้า
- [x] **กติกา: หน้าสาธารณะห้ามโชว์ราคาแพ็กเกจ** — ราคาอยู่หลังล็อกอินที่ `/billing` เท่านั้น · เทส `__tests__/components/public-pages.test.tsx` ล็อกไว้

---

## 6a. Routes / UI (MJD Mobile Order)

### โครงสร้าง Route Group และธีม
ทุก route ในระบบแบ่งเป็น **2 route group ที่มี root layout และชุด design token แยกกัน**:

| Route group | ครอบคลุม | `data-theme` | ธีม |
|---|---|---|---|
| `app/(staff)/…` | `/pos/*`, `/products`, `/categories`, `/reports`, `/users`, `/settings`, `/mobile-order/*` (รวม KDS) | `staff` | teal `#01787B` · Inter + Anuphan + JetBrains Mono |
| `app/(customer)/…` | `/order/[qrToken]/*` | `customer` | ส้ม `#E8571F` บนครีม `#FBF8F5` · Prompt + Sarabun |

- ทั้งสองกลุ่มเป็น **root layout แยกกัน** (ไม่มี `app/layout.tsx` กลาง) — แต่ละกลุ่ม render `<html>`/`<body>`
  ของตัวเอง และโหลดเฉพาะฟอนต์ของธีมตัวเอง (หน้าลูกค้าเปิดบนเน็ตมือถือ ไม่ควรโหลดฟอนต์ฝั่งพนักงานทิ้งเปล่า)
- `app/globals.css` เก็บ token ทั้งสองชุดในไฟล์เดียว — token เชิงโครงสร้าง (spacing/radius/shadow/สเกลฟอนต์)
  อยู่ใน `:root` ใช้ร่วมกัน, **เฉพาะสีกับ font-family** แยกใต้ `[data-theme="staff"]` / `[data-theme="customer"]`
- component class ทั้งหมด (`.btn`, `.card-ui`, `.chip`, …) ต้องอ้าง token เชิงความหมาย (`var(--brand)`,
  `var(--surface)`, `var(--ink)`) **ห้ามอ้างชื่อสีตรง ๆ** เพื่อให้ class ชุดเดียวใช้ได้ทั้งสองธีม
- **สีของร้าน (F21)**: `(customer)/layout.tsx` อ่าน `StoreSettings.themeColor` แล้วเซ็ต
  `style={{ '--brand': themeColor }}` บน `<body>` — inline style ชนะ `[data-theme]` เสมอ ไม่ต้อง generate
  CSS ใหม่ต่อร้าน

> ⚠️ **กับดัก**: root layout แยกกันแปลว่าไม่มี provider/state ที่แชร์ข้ามสองกลุ่ม และการนำทางข้ามกลุ่มเป็น
> full page load — ยอมรับได้เพราะลูกค้ากับพนักงานไม่สลับหน้ากันอยู่แล้ว แต่ component ที่ใช้ร่วมกันต้องไม่ผูก
> กับ provider ของกลุ่มใดกลุ่มหนึ่ง

### Customer-facing (public, ไม่ต้อง login, ระบุ session ผ่าน token ที่ไม่ใช่ raw tableId ใน URL)
- `/order/[qrToken]` — resolve token → เปิด/เข้า `TableSession` → redirect ไปเมนู
- `/order/[qrToken]/menu` — เมนูดิจิทัล + เมนูแนะนำ (F14)
- `/order/[qrToken]/item/[menuItemId]` — รายละเอียด/ปรับแต่งเมนู
- `/order/[qrToken]/cart` — ตะกร้าก่อนยืนยัน
- `/order/[qrToken]/confirmed` — ยืนยันออร์เดอร์แล้ว
- `/order/[qrToken]/status` — progress bar 4 ขั้น (ส่งแล้ว/รับออร์เดอร์/กำลังปรุง/พร้อมเสิร์ฟ) + footer สั่งเพิ่ม/
  เรียกพนักงาน/เช็กบิล — **โพลสถานะทุก 3–5 วินาที** ผ่าน route handler ไม่ใช้ WebSocket ฝั่งลูกค้า (ดูหมายเหตุ
  Realtime ด้านล่าง)
- `/order/[qrToken]/call-staff` — เรียกพนักงาน (F15)
- `/order/[qrToken]/check-bill` — เช็กบิล (F16)
- `/order/[qrToken]/pay` — เลือกวิธีชำระ (F17)
- `/order/[qrToken]/pay/promptpay` — QR ชำระเงิน + countdown + auto-poll
- `/order/[qrToken]/pay/success` — สำเร็จ + CRM upsell
- `/order/[qrToken]/join` — สมัครสมาชิก (F22)

### Staff-facing (ผ่าน guard เดิม เหมือน `/pos/...` — namespace ใหม่ `/mobile-order/...`)
- `/mobile-order/tables` — ผังโต๊ะ (F11)
- `/mobile-order/notifications` — การแจ้งเตือน (F12)
- `/mobile-order/tables/[tableId]` — รายละเอียดออร์เดอร์ต่อโต๊ะ (F13)
- `/mobile-order/tables/[tableId]/billing` — ปิดบิล/รับชำระเงิน (F17)
- `/mobile-order/qr-codes` — จัดการ QR Code (F20)
- `/mobile-order/settings` — POS Manager: ตั้งค่าธีม/แบรนด์/เมนูเด่น (F21)

### ร้านนวด (Phase 20 — โผล่เมื่อ `StoreSettings.spaEnabled`)
- `/spa/therapists` — พนักงานนวด: ประวัติ/ทักษะ/เปิด-ปิดใช้งาน (F27 · สิทธิ์ `SPA_THERAPISTS`)
- `/spa/shifts?week=YYYY-MM-DD` — ตารางกะรายสัปดาห์ + คัดลอกไปทั้งสัปดาห์ (F28 · สิทธิ์ `SPA_THERAPISTS`)
- `/spa/bookings?date=YYYY-MM-DD` — ตารางจองรายวัน + ฟอร์มจอง + เช็กอิน (F28 · สิทธิ์ `SPA_BOOKINGS`) — **ยอมให้เลือกวันอนาคต**
- `/spa/board` — กระดานสด ใครว่าง/ห้องไหนใช้อยู่ (F28 · สิทธิ์ `SPA_BOOKINGS`)
- `/spa/reports?from=&to=` — รายงานยอด/ครั้ง/นาทีต่อพนักงานนวด (F29 · สิทธิ์ `SPA_THERAPISTS` หรือ `REPORTS`)
- `/spa/therapists/[therapistId]?from=&to=` — ประวัติการให้บริการรายคน (F29 · สิทธิ์เดียวกับรายงาน)
> ทุกหน้า (ยกเว้นประวัติรายคน)เด้งกลับพร้อมคำแนะนำเมื่อร้านยังไม่เปิดตัวเลือกร้านนวด · ปิดบิลของคิวนวดใช้ `/mobile-order/tables/[tableId]/billing` เดิม

### Kitchen
- `/mobile-order/kitchen` — Kitchen Display System (F18) แสดงเฉพาะเมื่อ `StoreSettings.hasKDS = true` —
  แนะนำให้ใช้บัญชี "kitchen station" ที่ใช้ร่วมกัน (shared login) แทนการเปิดข้อยกเว้น no-auth เนื่องจาก
  requirement ไม่ได้ระบุบัญชีแยกต่อพ่อครัว/แม่ครัว

### Sidebar / Navigation
- เพิ่มกลุ่มเมนู **"MJD Mobile Order"** → ผังโต๊ะ / การแจ้งเตือน (พร้อม badge นับ `Notification` ที่ `PENDING`) /
  จัดการ QR / ตั้งค่า — แสดงให้ผู้ใช้ที่ล็อกอินแล้วทุกคนเท่ากัน (v1 ยังไม่มี RBAC เหมือนเมนูอื่น)

### Realtime Transport (ตัดสินใจใหม่ 2026-09-16 — ทำแล้ว)
- **SSE (Server-Sent Events) แทน Socket.IO** เพราะ Socket.IO ต้องมี custom server ซึ่งชนกับ `output: "standalone"` + blue/green
  ส่วน SSE เป็น route handler ธรรมดา และทุกอย่างที่ต้อง realtime ในระบบนี้เป็นทางเดียว server → หน้าจอ (การกดทั้งหมดผ่าน Server Action)
- **`lib/realtime.ts`** — event bus ในโปรเซสต่อร้าน (`publishStoreEvent(storeId, topic)` · topic: tables/orders/notifications/payments/menu/bookings)
  · **event ไม่พกข้อมูล** แค่บอกว่าอะไรเปลี่ยน ผู้รับไป refresh/fetch เองผ่านด่านสิทธิ์ปกติ → ไม่มีทางรั่วข้ามร้าน · action/ปิดบิลทุกเส้นทาง
  publish หลังเขียน DB สำเร็จ (helper `revalidateXPages(storeId)` + `closeSessionWithPayment`)
- **Staff/Kitchen**: `GET /api/events` (ต้องล็อกอิน+อยู่ในร้าน ช่องผูกกับ storeId ของ context) → `components/auto-refresh.tsx`
  ใช้ `useRealtime()` → `router.refresh()` ทันที (debounce 300 ms) · **polling ยังอยู่เป็นทางสำรอง** (ชะลอเป็น 60 วิเมื่อต่อได้)
  เพราะ bus อยู่ในโปรเซสเดียว — ตอนสลับสี blue/green event อาจหล่นช่วงสั้น ๆ · รันหลายอินสแตนซ์เมื่อไหร่ค่อยย้ายไป Postgres LISTEN/NOTIFY
- **Customer**: `GET /api/order/[qrToken]/events` (ยึด qrToken · ได้เฉพาะ topic orders/payments/tables) → หน้า สถานะ/ชำระเงิน ดึงใหม่ทันที
  · polling สำรอง 4 วิ → 20 วิเมื่อต่อได้ · ต่อได้แม้ QR ถูก invalidate แล้ว (หน้า pay ต้องเห็น "จ่ายสำเร็จ")
- heartbeat 25 วิ + header `X-Accel-Buffering: no` → ผ่าน nginx ได้โดยไม่แก้ config · เทส `realtime.test.ts` + `realtime-routes.test.ts`

---

## 7. Out of Scope (v1)

ระบุชัดเพื่อกันขอบเขตบวม — ออกแบบ schema/โครงสร้างให้ต่อยอดได้ในอนาคตแต่ไม่ทำใน v1 นี้:

**ฝั่งคลังสินค้า (เดิม)**
- หลายคลัง (multi-warehouse)
- การอนุมัติเบิก (approval workflow)

**ฝั่ง POS (ใหม่)**
- Refund บางส่วน / split payment ในบิลเดียว (v1 คือ void ทั้งบิลเท่านั้น จ่ายด้วยวิธีเดียวต่อบิล)
- ส่วนลดรายสินค้า / โปรโมชั่น / คูปอง (v1 มีแค่ส่วนลดท้ายบิล)
- เชื่อมเครื่องพิมพ์ใบเสร็จจริง (ESC/POS) และลิ้นชักเก็บเงิน (cash drawer) — v1 พิมพ์ผ่าน browser เท่านั้น
- ระบบกะเต็มรูปแบบ (เปิดกะ/นับเงินสดตั้งต้น opening float) — มีแค่ **ปิดยอดได้หลายรอบต่อวัน** (ดู F9 · 2026-09-29) ไม่มีเปิดกะ
- ลูกค้า/สมาชิก (CRM) — **สมัครสมาชิกด้วยเบอร์โทร + ได้แต้มอัตโนมัติตอนจ่ายเงินอยู่ใน scope แล้ว** (ดู F22)
  ส่วนที่ยังไม่ทำ: การใช้แต้มแลกส่วนลด/ของรางวัล (redemption), ระดับสมาชิก (tier), และการรวมแต้มข้ามสาขา
  (multi-branch)
- บัตรเครดิต/เดบิต (CARD) ผ่าน **payment gateway ในแอป** ยังไม่ทำ (คงเดิม) — แต่ CARD ผ่าน **เครื่อง EDC ที่
  เคาน์เตอร์ (พนักงานยืนยันด้วยมือ)** สำหรับบิลจาก MJD Mobile Order **อยู่ใน scope แล้ว** (ดู F17) เพราะ
  trust model เหมือน TRANSFER ทุกประการ ไม่ใช่การเชื่อมระบบชำระเงินจริง

**ฝั่ง MJD Mobile Order (ใหม่)**
- ~~รองรับหลายสาขา/หลายร้าน (multi-store) — v1 มี `StoreSettings` เดียวทั้งระบบ~~ → **ย้ายเข้า scope แล้ว
  (2026-09-14) ดู Phase 13 ท้าย §8** — v1 ที่ส่งมอบแล้วยังเป็นร้านเดียว การแยกร้านเริ่มตั้งแต่ Phase 13
- แบ่งบิล/หารบิลระหว่างลูกค้าหลายคนที่โต๊ะเดียวกัน (split bill)
- ตัดสต็อกวัตถุดิบตามสูตร/BOM เมื่อขายเมนูอาหาร — `MenuItem` เป็น catalog แบน ไม่ผูกกับ `Product`/`StockTransaction`
- ระบบชำระเงินผ่าน payment gateway จริงในแอป (คงเฉพาะ EDC ภายนอกสำหรับ CARD)
- โหมด offline สำหรับ POS/KDS — สมมติว่ามีอินเทอร์เน็ตต่อ MJD Cloud Server ตลอด (เครื่องพิมพ์ครัวเท่านั้นที่ทำงาน
  ผ่าน LAN/USB/Serial โดยไม่ง้อเน็ต)
- รายงานเฉพาะทาง เช่น รอบหมุนโต๊ะเฉลี่ย (table turnover analytics) — ใช้ `/reports` เดิมสำหรับยอดขายรวมไปก่อน
- ระบบจองโต๊ะล่วงหน้า/คิว (reservation/waitlist)
- Refund บางส่วนหลังปิดบิลของมือถือออร์เดอร์ — ใช้กติกา Void เดิม (F6) เท่านั้น (void ทั้งบิล same-day)

**ฝั่งสิทธิ์ผู้ใช้ (Role-Based Permission)**
- **ข้อยกเว้นตั้งแต่ Phase 13 (2026-09-14)**: บทบาทขั้นต่ำ `OWNER` / `STAFF` ต่อร้าน (`StoreMember.role`) และ
  `User.isPlatformAdmin` ถูกดึงเข้า scope เพราะแยกไม่ได้จาก multi-store — **ไม่ใช่** RBAC ตาม §4 (ไม่มี matrix
  สิทธิ์ราย resource) ข้อความด้านล่างยังใช้กับ RBAC เต็มรูปแบบตามเดิม
- **ระบบสิทธิ์ตามบทบาททั้งระบบอยู่นอกขอบเขต v1** — ไม่มีตาราง `Role` / `RolePermission`, ไม่มี `User.roleId`,
  ไม่มี page guard เช็ค `VIEW` และไม่มี action guard เช็ค `ADD`/`EDIT`/`DELETE`
  v1 มีด่านเดียวคือ **ล็อกอินแล้วหรือยัง** — ผ่านด่านนี้แล้วเข้าได้ทุกหน้า ทำได้ทุก action เท่ากันทุกคน
- แบบที่ออกแบบไว้แล้ว **ยังคงอยู่ในเอกสารนี้ในฐานะพิมพ์เขียวของเฟสถัดไป ไม่ใช่ข้อผูกพันของ v1** ได้แก่
  [§4 ระบบสิทธิ์ผู้ใช้](#4-ระบบสิทธิ์ผู้ใช้-better-auth--role-based-permission) ทั้งหัวข้อ · ส่วน `Role`,
  `RolePermission`, `User.roleId`, enum `PermissionAction`, enum `ResourceKey` ใน §2 Data Model ·
  F10 ใน §5 · route `/roles` และย่อหน้า Sidebar/Auth ใน §6 ·
  หัวข้อ "Phase ถัดไป (ยังไม่กำหนดวัน)" ท้าย §8 (เดิมคือ Phase 2.6)
- เมื่อยกมาทำจริงในเฟสถัดไป ขอบเขตต่อไปนี้ยังคงถูกกันออกอยู่ดี:
  - ผู้ใช้ 1 คนมีได้เพียง 1 บทบาท (ไม่รองรับหลายบทบาทซ้อนกันต่อผู้ใช้)
  - ไม่มีสิทธิ์ระดับ "แถว/รายการ" (row-level เช่น "เห็นเฉพาะบิลของตัวเอง") — คุมสิทธิ์ระดับหน้า/โมดูลเท่านั้น
  - ไม่มี audit log การเปลี่ยนแปลงสิทธิ์ (ใครแก้ role ให้ใคร เมื่อไหร่)

---

## 8. แผนการพัฒนา

### ✅ Phase 1 — Foundation (วันที่ 1)
ตั้งรากฐานโปรเจกต์ ฐานข้อมูล และสมองของโปรเจกต์

- [x] ตั้งโปรเจกต์ Next.js 16 (App Router) + TypeScript ด้วย pnpm
- [x] ติดตั้งและตั้งค่า Tailwind CSS v4 + shadcn/ui
- [x] วางโครง **route group 2 กลุ่ม** `app/(staff)/` + `app/(customer)/` เป็น root layout แยกกัน พร้อม
      design token 2 ชุดใน `app/globals.css` (`[data-theme="staff"]` / `[data-theme="customer"]`)
      ตาม [§6a โครงสร้าง Route Group และธีม](#6a-routes--ui-mjd-mobile-order) — ทำตั้งแต่แรกจะได้ไม่ต้อง
      รื้อโครง `app/` ตอน Phase 9
- [x] ติดตั้ง Prisma + เขียน schema: `Product`, `StockTransaction`, `enum TransactionType {IN, OUT}`
- [x] เชื่อมต่อ PostgreSQL (ตั้ง `DATABASE_URL` ใน `.env`)
- [x] รัน migration ครั้งแรก (`prisma migrate dev --name init`)
- [x] เขียน seed script + Seed ข้อมูลตัวอย่าง **SKU-1001 ถึง SKU-1007**
- [x] วาง `CLAUDE.md` (สมองของโปรเจกต์: โครงสร้าง, คำสั่ง, convention)
- [x] ตรวจสอบ: `pnpm dev` เปิดได้ + `prisma studio` เห็นข้อมูล seed 7 รายการ

### ✅ Phase 2 — Core Features (วันที่ 2)
ฟีเจอร์หลักที่ใช้งานได้จริง

- [x] CRUD สินค้าครบวงจร (Create / Read / Update / Delete) ผ่าน Server Actions + Zod
- [x] หน้ารายการสินค้า + ค้นหา/กรอง
- [x] Stock In: ฟอร์ม → `prisma.$transaction` (สร้าง txn + เพิ่ม quantity)
- [x] Stock Out: ฟอร์ม → `prisma.$transaction` (ตรวจยอด + **กันเบิกเกิน** + สร้าง txn + ลด quantity)
- [x] Dashboard: สรุปยอด + มูลค่าสต็อก + รายการเคลื่อนไหวล่าสุด
- [x] แจ้งเตือนสินค้าใกล้หมด (`quantity ≤ reorderPoint`) + Badge นับจำนวน
- [x] Custom Slash Commands สำหรับงานที่ทำบ่อย (`/action`, `/check`, `/migration`, `/create-crud`, `/add-feature`, `/review-code` ใน `.claude/commands/`)
- [x] ระบบ Auth (Better Auth): login / register / forgot-password / reset-password + guard ทุกหน้าด้วย proxy
      (Next.js 16)
- [x] หน้าเสริมตาม design + เชื่อมลิงก์ใน Sidebar/ProfileMenu: **รายงาน** (`/reports` — สรุป 30 วัน + กราฟ),
      **ผู้ใช้งาน** (`/users` — list จากตาราง user), **ตั้งค่า** (`/settings` — แก้โปรไฟล์/เปลี่ยนรหัสผ่านผ่าน Better Auth)

### ✅ Phase 2.5 — POS Module (แทรกต่อจาก Phase 2 ก่อนเริ่ม Phase 3)
เพิ่มระบบขายหน้าร้าน ต่อยอดจากกลไก Stock Out เดิม

- [x] เพิ่ม schema: `Sale`, `SaleItem`, enum `PaymentMethod`, enum `SaleStatus`, `StockTransaction.saleId` (FK optional)
- [x] รัน migration: `20260903041500_add_pos` — **เขียน SQL เอง** ไม่ใช้ `migrate dev` เพราะการย้าย
      `product.category` (String) → `categoryId` (FK) ต้อง backfill ข้อมูลก่อนลบคอลัมน์ (ดูกับดักใน CLAUDE.md)
- [x] Server actions (Zod validation ตาม pattern เดียวกับ Stock In/Out เดิม):
  - `createSale` — checkout, atomic `$transaction`, กันขายเกินสต็อก
  - `voidSale` — atomic `$transaction`, ตรวจ same-day, สร้าง StockTransaction(IN) ชดเชย
  - `listSales`, `getSaleById` — สำหรับหน้าประวัติการขาย
- [x] Auto sale-number generator รูปแบบ `INV-000001` (max +1 **+ `pg_advisory_xact_lock`** — max+1 เฉย ๆ
      ชนกันจริงตอนขายพร้อมกัน 8 บิล ผ่านแค่ 5 · มีเทส concurrent ยืนยัน)
- [x] หน้า `/pos` — product picker + cart + checkout dialog + receipt/print view
- [x] หน้า `/pos/history` — list + filter วันที่/สถานะ + void action
- [x] Sidebar: เพิ่มเมนู "ขายหน้าร้าน (POS)" และ "ประวัติการขาย"
- [x] Dashboard: การ์ดยอดขายวันนี้ / จำนวนบิลวันนี้ / รายการขายล่าสุด
- [x] `/reports`: กราฟยอดขาย 30 วัน, สินค้าขายดี Top N, สัดส่วนวิธีชำระเงิน
- [x] Seed script: เพิ่มตัวอย่างบิลขาย ~5-10 บิล (คละวิธีชำระเงิน + มีบิล voided อย่างน้อย 1 บิล) สำหรับ demo/report
- [x] เพิ่ม schema: `Category`, เปลี่ยน `Product.category` (String) เป็น `Product.categoryId` (FK → Category) +
      migrate ข้อมูลหมวดหมู่เดิมที่เป็น string ให้กลายเป็น Category record
- [x] เพิ่ม schema: `CashierClosing` + unique `(cashierId, closingDate)`
- [x] Server actions: `createCategory`, `updateCategory`, `deleteCategory` (block ถ้ามีสินค้าผูกอยู่)
- [x] Server actions: `closeCashierDay` (atomic — สรุปยอด + บันทึก CashierClosing), `getTodayClosingStatus`,
      `listClosingHistory`
- [x] แก้ `voidSale` ให้ตรวจก่อนว่ามี `CashierClosing` ของแคชเชียร์+วันนั้นแล้วหรือยัง ถ้ามี → ปฏิเสธการ void
- [x] หน้า `/categories` (list + create/edit/delete dialog)
- [x] หน้า `/pos/closing` (สรุปยอดวันนี้ + ฟอร์มนับเงินสด + ประวัติปิดยอด)
- [x] Sidebar: เพิ่มเมนู "หมวดหมู่สินค้า" และ "ปิดยอดประจำวัน"
- [x] ตรวจสอบ: ขายเกินสต็อกที่มี → ถูกปฏิเสธทั้งบิล ไม่ตัดสต็อกบางส่วน; checkout และ void เป็น atomic ทั้งคู่
      (ทดสอบ concurrent checkout ไม่ทำให้สต็อกติดลบ); ตัวเลข Dashboard/Reports ตรงกับข้อมูล Sale จริงเสมอ
      รวมถึงหลัง void; ลบหมวดหมู่ที่มีสินค้าผูกอยู่ไม่ได้; ปิดยอดซ้ำวันเดิมไม่ได้; void บิลหลังปิดยอดแล้วไม่ได้

> ℹ️ **Phase 2.6 (Role-Based Permission) ถูกยกออกจากไทม์ไลน์ v1 แล้ว** — checklist เดิมย้ายไปอยู่ท้ายหัวข้อนี้
> ใต้ Phase 5 ในชื่อ "Phase ถัดไป (ยังไม่กำหนดวัน)" · เหตุผลดูที่ [§7 Out of Scope](#7-out-of-scope-v1)

### ✅ Phase 3 — Agentic Quality (วันที่ 3)
ยกระดับคุณภาพด้วย agent, MCP และ automation

- [x] Sub-agent: `code-reviewer` (รีวิวโค้ดตาม convention โปรเจกต์)
- [x] Sub-agent: `test-writer` (เขียน/เติม test ให้ฟีเจอร์)
- [x] Sub-agent: `security-auditor` (ตรวจช่องโหว่/แนวปฏิบัติด้านความปลอดภัย)
- [x] MCP integration: **PostgreSQL MCP** (query/inspect DB) + **GitHub MCP** (issue/PR)
      — `.mcp.json` (อยู่ใน `.gitignore` เพราะมี credential) + `.mcp.json.example` ที่ commit ไว้ให้ทีมคัดลอก
      > ⚠️ กับดัก: connection string ใน `.mcp.json` ต้องตรงกับ `DATABASE_URL` ใน `.env` เป๊ะ ๆ
      > (host/port/user/ชื่อฐาน) ถ้าชี้ไปฐานที่ไม่มีอยู่จริง MCP จะต่อไม่ติดแบบเงียบ ๆ ·
      > GitHub MCP ให้อ่าน token จาก `${GITHUB_TOKEN}` **ห้ามเก็บ token ไว้ในไฟล์**
- [x] Hooks: lint / format อัตโนมัติหลังแก้ไขโค้ด (post-edit hook)
      — `.claude/settings.json` (commit เข้า git ให้ทีมใช้ร่วมกัน) เรียก `.claude/hooks/post-edit.mjs`
      ทุกครั้งที่ `Edit`/`Write` ไฟล์ `.ts`/`.tsx`: รัน `eslint --fix` เฉพาะไฟล์นั้น แล้วเตือนถ้าเจอ
      semicolon ปิดท้ายบรรทัด (กติกาข้อ 1) · เขียนเป็น Node ไม่ใช่ shell เพราะเครื่อง Windows ของทีมไม่มี `jq`
- [x] ตรวจสอบ: แก้โค้ดแล้ว hook รัน lint อัตโนมัติ, เรียก sub-agent ทำงานได้
      — ทดสอบ hook ด้วยการป้อน payload จริงเข้า stdin: ไฟล์สะอาดต้องเงียบ, ไฟล์ที่มี semicolon ต้องรายงานเลขบรรทัดถูกต้อง
      > ⚠️ MCP ต่อฐานจริงได้ต่อเมื่อเปิด Docker Desktop (พอร์ต 5435) และเปิด Claude Code ใหม่ · ตรวจด้วย `/mcp`

### ✅ Phase 4 — Team & Containerization (วันที่ 4)
ทำงานเป็นทีมและแพ็กเป็น container

- [x] แชร์ `.claude/` config ผ่าน Git ให้ทีมใช้ร่วมกัน (agents, commands, hooks, settings)
- [x] Git workflow: commit message convention (Conventional Commits) — [`CONTRIBUTING.md`](../CONTRIBUTING.md)
      (ตาราง type/scope, กติกาตั้งชื่อ branch, checklist ก่อนเปิด PR, สิ่งที่เกิดขึ้นหลัง merge เข้า `main`)
- [x] PR template + แนวทาง code review — [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md)
      มี checklist แยกตามสิ่งที่แตะ (สต็อก/เงิน · Server Action · schema) และหัวข้อ "ผลกระทบตอน deploy"
      · แนวทาง review 5 ข้อเรียงตามความสำคัญอยู่ท้าย `CONTRIBUTING.md`
- [x] `Dockerfile` แบบ multi-stage build (ใช้ Next.js `output: 'standalone'`)
      — stage `runner` (แอป) + stage `migrator` (prisma CLI + schema + migrations + seed)
- [x] `docker-compose.yml` (บริการ app + postgres) + healthcheck
      · `docker-compose.prod.yml` (stack บน VPS) ต้อง commit เข้า git ด้วย — CI scp ทับไฟล์บน server ทุกครั้งที่ deploy
- [x] CI ด้วย GitHub Actions: build + push image ไป `ghcr.io` (`:latest` + `:sha-xxxx` และ `:latest-migrate`)
- [x] ตรวจสอบ: `docker compose up` รันแอป + DB ได้ครบ, CI ผ่านและ push image สำเร็จ

### ✅ Phase 5 — Production (วันที่ 5) — ปิดครบ 2026-09-17 (ข้อสุดท้ายคือทดสอบสมัครสมาชิกด้วยอีเมลจริง)
นำขึ้น production พร้อมความปลอดภัยและการดูแล

- [x] Deploy บน VPS Ubuntu: SSH hardening (ปิด password login, key-only), สร้าง user ไม่ใช่ root
      > รัน `ops/setup-vps.sh` บน VPS แล้ว (2026-09-04) · ตรวจจากภายนอกผ่านทั้งสองเงื่อนไข:
      > ล็อกอินด้วย key ได้ปกติ และ `ssh -o PubkeyAuthentication=no` ได้ `Permission denied (publickey)`
      > · `sshd -T` ยืนยัน `permitrootlogin no` + `passwordauthentication no` · fail2ban `active`
      > ⚠️ สคริปต์เดิมเขียน `/etc/sudoers.d/90-deploy` เป็น `NOPASSWD:ALL` = ใครได้ SSH key
      > (ซึ่งเก็บใน GitHub Secrets ของ CI ด้วย) ก็ได้ root ทันที — **ลบไฟล์นั้นออกแล้ว** และแก้สคริปต์
      > ให้เปิด NOPASSWD:ALL เฉพาะตอนบัญชียังไม่มีรหัสผ่านเท่านั้น
      > 🔧 `ops/setup-vps.sh` ทำครบทั้ง user `deploy` + fail2ban + drop-in `01-hardening.conf` แล้ว
      > **แต่ยังไม่เคยรันบน VPS** — ต้องรันด้วยมือพร้อม public key จริง (พลาดแล้วล็อกตัวเองออกจากเครื่องได้)
      — ใช้ user `deploy` (ไม่ใช่ root) · เปิด fail2ban ให้ `active` · รัน `harden-ssh.sh`
      เกณฑ์ผ่าน (ตรวจจากภายนอก): ต่อด้วย password → `Permission denied (publickey)` และเข้าด้วย key ได้ปกติ
      > กับดัก: แก้ `PasswordAuthentication` ใน `/etc/ssh/sshd_config` เฉย ๆ **ไม่มีผล** เพราะ Ubuntu
      > `Include /etc/ssh/sshd_config.d/*.conf` ไว้บรรทัดบนสุดและ OpenSSH ใช้ "ค่าแรกที่เจอชนะ" —
      > ไฟล์ `60-cloudimg-settings.conf` ของผู้ให้บริการจึงชนะเสมอ ต้องวางไฟล์ที่เรียงมาก่อน
      > (`01-hardening.conf`) หรือปิดบรรทัดในไฟล์นั้นด้วย
- [x] UFW firewall (เปิดเฉพาะ 22/80/443) — `ufw` ต้องมีสถานะ `active/enabled` และตรวจจากภายนอกแล้ว
      > `ufw status` = `active` เปิดเฉพาะ OpenSSH / 80/tcp / 443/tcp · `ss -tln` ยืนยันว่าแอปทั้งสองสี
      > ผูกกับ 127.0.0.1 เท่านั้น และ postgres ไม่ map ออก host เลย จึงไม่ทะลุ UFW ผ่าน iptables ของ Docker
      > 🔧 อยู่ในขั้นที่ 4 ของ `ops/setup-vps.sh` แล้ว · **รันพร้อมกับ SSH hardening ข้างบน**
      > พอร์ตของแอปทั้งสองสีผูกกับ 127.0.0.1 อยู่แล้ว จึงไม่ทะลุ UFW ผ่าน iptables ของ Docker
      ต้องเปิดเฉพาะ 22/80/443 จริง (3000 และ 5432 ต้องปิด)
      > ⚠️ Docker เขียน iptables เองจึง **ทะลุกฎ UFW** ได้: พอร์ตที่ `ports:` ประกาศไว้จะเปิดออกเน็ต
      > แม้ UFW จะ deny — ต้องผูกเป็น `127.0.0.1:3000:3000` ใน `docker-compose.prod.yml` เสมอ
      > (ให้ nginx ต่อผ่าน loopback)
- [x] Nginx reverse proxy ไปยัง app container (`/etc/nginx/sites-enabled/posmobileorder` → `127.0.0.1:3001`,
      gzip + cache `/_next/static` 1 ปี)
- [x] HTTPS ด้วย Let's Encrypt (certbot) + auto-renew (cert `posqr.jayjayservices.com` ออกโดย Let's Encrypt,
      `/etc/cron.d/certbot` ต่ออายุอัตโนมัติ, HTTP → HTTPS 301)
- [x] CD อัตโนมัติ: pull image ใหม่ + **zero-downtime restart** — ปลดเงื่อนไข `vars.DEPLOY_ENABLED`
      > ตั้งบน VPS แล้วด้วย `ops/setup-zero-downtime.sh` · `ops/verify-zero-downtime.sh` วัดจริงบน
      > production: **36 คำขอ ล้ม 0 ครั้ง** ตลอดช่วงสลับ green → blue (2026-09-04)
      > · sudoers แบบจำกัด (`nginx -t` / `-s reload` / `tee` upstream) พิสูจน์แล้วว่าพอสำหรับ CI
      > หลังถอด `NOPASSWD:ALL` ออก · คอนเทนเนอร์เดิมชื่อ `posmobileorder-app` ถูกลบทิ้งแล้ว
      > (ไม่งั้นจองพอร์ต 3001 ค้างจนสลับรอบถัดไปชนพอร์ต)
      > **หมายเหตุ**: job `deploy` ของ CI จะได้วิ่งเส้นทางใหม่นี้ครั้งแรกตอน merge เข้า `main`
      > 🔧 **โค้ดครบแล้ว รอรันบน VPS**: `docker-compose.prod.yml` แยกเป็น `app-blue`/`app-green`
      > (profile ละสี ผูก 127.0.0.1 ทั้งคู่) · `ops/switch-deploy.sh` สลับสี · `ops/setup-zero-downtime.sh`
      > ตั้งเครื่องครั้งเดียว (upstream + sudoers เฉพาะ `nginx -t`/`-s reload` + `max-concurrent-downloads`)
      > · CI เรียงเป็น pull → migrate → `switch-deploy.sh` แล้ว
      > **ติ๊กได้เมื่อรัน `bash ops/verify-zero-downtime.sh` บน VPS แล้วได้ล้ม 0 ครั้ง**
      ลำดับใน job `deploy`: tag image เดิมเป็น `:previous` → pull → **migrate ก่อน** →
      `ops/switch-deploy.sh` สลับ blue/green
      - รันแอปสองชุดสลับกัน `app-blue` (127.0.0.1:3001) / `app-green` (3002) — สีเดียวเท่านั้นที่รับ traffic
      - nginx ชี้ผ่าน `upstream pos_app` ใน `/etc/nginx/conf.d/pos-upstream.conf` ที่สคริปต์เขียนทับทุกครั้ง
      - สตาร์ตสีใหม่ → รอ healthcheck → ตรวจพอร์ตซ้ำ → สลับ upstream → `nginx -s reload` (graceful) →
        ยืนยันผ่าน HTTPS → **ค่อยหยุดสีเก่า** · ล้มขั้นไหนก็ไม่แตะ nginx ของเดิมยังรับ traffic ต่อ
      - ตั้งค่าครั้งเดียวด้วย `sudo bash ops/setup-zero-downtime.sh` (เปิด NOPASSWD เฉพาะ `nginx -t`/`-s reload`)
      - **เกณฑ์ผ่าน: ยิง `/api/health` ทุก 0.2 วินาทีตลอดช่วงสลับสี ต้องไม่มีคำขอใดล้มเลย (ล้ม 0 ครั้ง)**
      > ⚠️ กับดัก: ช่วง `docker pull` image ใหม่ (~300MB บนเครื่อง 2 vCPU) แอปอาจตอบช้าจน
      > timeout ได้ราว 40 วินาที **ก่อน** ถึงขั้นสลับสี — ลดผลกระทบด้วยการตั้ง
      > `max-concurrent-downloads` ใน `/etc/docker/daemon.json` (ต้องใช้ sudo)
- [x] Backup strategy: dump PostgreSQL ตามรอบ — `ops/backup-db.sh` + cron ทุกวัน 03:17
      (`pg_dump -Fc` → ตรวจไฟล์ด้วย `pg_restore --list` → เก็บย้อนหลัง 14 วัน → ล้มเหลวเมื่อไหร่ส่งอีเมลเตือน)
      · ซ้อมกู้คืนด้วย `ops/restore-db.sh --drill` — ต้องกู้ได้ครบทุกตารางโดยไม่แตะฐานจริง
      · **สำเนาที่สองนอก VPS**: `ops/pull-backup.ps1` + Windows Task Scheduler (`MJD-PullBackup`)
      ดึง dump ลงเครื่องผู้ใช้ (`D:\MJD_Backup`) ทุกวัน 20:00 เก็บย้อนหลัง 60 วัน
      > ⚠️ สำเนาที่สองดึงได้ **เฉพาะตอนเปิดเครื่อง** ถ้าปิดคอมยาวจะได้เท่าที่ VPS ยังไม่หมุนทิ้ง (14 วัน)
      > ถ้าต้องการสำเนาที่ทำงานตลอดเวลา ติดตั้ง `rclone` แล้วตั้ง `BACKUP_REMOTE=` ใน `.env`
      > (ให้ `ops/backup-db.sh` รองรับ path นี้ไว้ตั้งแต่แรก เผื่อต่อปลายทาง S3/B2 ภายหลัง)
- [x] Rollback strategy: กลับไป image เวอร์ชันก่อนหน้าได้ — `ops/rollback.sh <tag>`
      > ทดสอบบน production แล้ว: `latest` → `previous` → `latest` ผ่านทั้งสองทาง health 200 ทุกครั้ง
      > และย้อนแบบไม่มี downtime ด้วยเพราะเรียก `switch-deploy.sh` ต่อ (2026-09-04)
      > 🔧 สคริปต์พร้อมแล้ว และย้อนแบบไม่มี downtime ด้วย (เรียก `switch-deploy.sh` ต่อ)
      > **เหลือทดสอบสลับ `latest` ↔ `previous` บน VPS จริง — health ต้องผ่านทั้งสองทาง**
      เปลี่ยน `APP_TAG` ใน `.env` → pull (หรือใช้ image บนเครื่องถ้าดึงไม่ได้) → `up -d --wait` → เช็ก health
      ไม่ผ่านใน 60 วิ ย้อนค่ากลับให้เอง · CD เก็บ tag `:previous` ไว้ทุกครั้งจึงย้อนได้แม้ registry ล่ม
      · ทดสอบสลับ `latest` ↔ `previous` — health ต้องผ่านทั้งสองทาง
- [x] Monitoring: health check endpoint + alert เมื่อ service ล่ม — `/api/health` + `ops/health-alert.sh`
      > cron ทุก 5 นาทีทำงานอยู่จริงบน VPS · ทดสอบส่งอีเมลจริงผ่านครบทั้งสองทิศทาง (2026-09-04):
      > ล้มครั้งแรกไม่เตือน → ล้มครั้งที่ 2 ส่ง `ปกติ→ล่ม` → กลับมา 200 ส่ง `ล่ม→ปกติ`
      > ทดสอบด้วย `STATE_FILE`/`HEALTH_URL` แยก จึงไม่แตะ state ของ cron จริง
      > 🐞 **เจอบั๊กจริงตอนทดสอบ**: `json_str()` ใน `lib-common.sh` ใช้ `s/$/\\n/` ซึ่ง sed มองว่า
      > "ทุกบรรทัด" รวมบรรทัดสุดท้าย จึงเติม `\n` ต่อท้าย subject เสมอ แล้ว Resend ตอบ 422
      > `The \\n is not allowed in the subject field` — **อีเมลแจ้งเตือนไม่เคยส่งออกได้เลย**
      > ทั้งที่ทุกอย่างอื่นถูกหมด · host ไม่มี `node` (อยู่แต่ในคอนเทนเนอร์) เส้นทางที่ทำงานจริงจึงเป็น
      > fallback sed เสมอ — เวลาแก้ต้องทดสอบเส้นทางนั้น ไม่ใช่เส้นทาง node
      > `ALERT_EMAIL` ชี้กล่องจดหมายจริงของผู้ดูแลแล้ว และยิงทดสอบผ่านทั้งสองทิศทาง
      > ⚠️ ปลายทางต้องเป็นกล่องที่ **รับอีเมลขาเข้าได้จริง** — `mail.jayjayservices.com` กับ
      > `jayjayservices.com` ไม่มี MX เลย (ตั้งไว้ส่งออกอย่างเดียว) ตั้งเป็น `no-reply@` ของโดเมนนี้
      > จะ hard-bounce ทุกฉบับ เท่ากับระบบล่มแล้วไม่มีใครรู้
      > cron ทุก 5 นาทีทำงานอยู่จริงบน VPS แล้ว (log `ปกติ (HTTP 200)` ต่อเนื่อง)
      > ทดสอบตรรกะเปลี่ยนสถานะครบทั้งสองทิศทางด้วย `STATE_FILE`/`HEALTH_URL` แยก (ไม่แตะ state ของ cron จริง):
      > ล้มครั้งแรกไม่เตือน → ล้มครั้งที่ 2 เตือน `ปกติ→ล่ม` → กลับมา 200 เตือน `ล่ม→ปกติ`
      > **ติ๊กได้เมื่อเติม `RESEND_API_KEY`/`MAIL_FROM`/`ALERT_EMAIL` ลง `.env` บน server แล้วได้รับอีเมลจริง**
      > 🔧 สคริปต์พร้อมแล้ว (อ่านคอนเทนเนอร์ของสีที่รับ traffic อยู่ผ่าน `active_app_container`)
      > **เหลือติดตั้ง cron บน VPS แล้วทดสอบส่งจริงทั้งสองทิศทาง (ปกติ→ล่ม, ล่ม→ปกติ)**
      cron ทุก 5 นาที ส่งอีเมลผ่าน Resend **เฉพาะตอนสถานะเปลี่ยน** (ปกติ→ล่ม, ล่ม→ปกติ) ไม่สแปมซ้ำ
      ต้องล้มติดกัน 2 ครั้งถึงเตือน กันเตือนหลอกตอน deploy · ทดสอบส่งจริงให้ครบทั้งสองทิศทาง
- [x] **ต่อ mail provider จริง (Resend HTTP API) — ย้ายฟังก์ชันส่งอีเมลออกมาไว้ที่ `lib/mail.ts`**
      (`sendVerificationMail` / `sendResetPasswordMail`) แล้วให้ `lib/auth.ts` เรียกใช้
      - ตั้งค่าผ่าน env: `RESEND_API_KEY`, `MAIL_FROM`, `MAIL_REPLY_TO` (ไม่บังคับ)
      - โดเมนผู้ส่งที่ verify ไว้: `mail.jayjayservices.com` (SPF `v=spf1 include:amazonses.com ~all`,
        DKIM `resend._domainkey.mail`, MX return-path `feedback-smtp.ap-northeast-1.amazonses.com`)
      - ยังไม่ตั้งค่า key → dev พิมพ์ลิงก์ลง console เหมือนเดิม · production **throw ทิ้ง** ไม่พิมพ์ลิงก์ลง log
        เพราะลิงก์ยืนยัน/รีเซ็ตรหัสผ่านคือ credential ชั่วคราว
- [x] **เปิดยืนยันอีเมลตอนสมัครสมาชิก** (`emailVerification.sendOnSignUp` + `requireEmailVerification`)
      > โค้ดครบแล้ว: `requireEmailVerification: true`, หน้า `/verify-email` + ฟอร์มขอลิงก์ใหม่,
      > `/login` ดัก `EMAIL_NOT_VERIFIED` แล้วเสนอปุ่ม “ส่งอีเมลยืนยันอีกครั้ง”
      > **เกณฑ์ผ่านบน production ยังทดสอบไม่ได้** จนกว่า `.env` บน server จะมี `RESEND_API_KEY`/`MAIL_FROM`
      - สมัครเสร็จ → ส่งลิงก์ยืนยัน (อายุ 1 ชม.) → หน้าสมัครเปลี่ยนเป็นการ์ด "ตรวจอีเมลของคุณ" + ปุ่มส่งซ้ำ
      - บัญชีที่ยังไม่ยืนยันล็อกอินไม่ได้ (403 `EMAIL_NOT_VERIFIED`) — หน้า `/login` ต้องดักไว้
        แล้วเสนอปุ่ม "ส่งอีเมลยืนยันอีกครั้ง"
      - หน้าใหม่ `/verify-email` (public ใน `proxy.ts`) เป็นปลายทางหลังกดลิงก์ — สำเร็จแสดงการ์ดพร้อมปุ่มไปล็อกอิน
        ล้มเหลว (`?error=TOKEN_EXPIRED|INVALID_TOKEN|…`) แสดงเหตุผลภาษาไทย + ฟอร์มขอลิงก์ใหม่
      - เกณฑ์ผ่าน (ทดสอบบน production): ส่งผ่าน Resend ได้ message id,
        สมัคร → `emailVerified=false` + ไม่ auto sign-in, ล็อกอินก่อนยืนยัน → 403 `EMAIL_NOT_VERIFIED`,
        ขอลิงก์ใหม่ → 200, ไม่มี error ใน log ฝั่งแอป และชื่อภาษาไทยเก็บถูกต้อง (นับไบต์ UTF-8 ไม่เพี้ยน)
- [x] ตรวจสอบ: เข้าผ่าน HTTPS ได้, deploy ใหม่ไม่มี downtime, กู้คืนจาก backup ได้,
      สมัครสมาชิกแล้วได้รับอีเมลยืนยันจริงและยืนยันสำเร็จ,
      ขอลิงก์ลืมรหัสผ่านแล้วได้รับอีเมลจริงและตั้งรหัสผ่านใหม่สำเร็จ
      - [x] เข้าผ่าน HTTPS ได้ (HTTP → HTTPS 301, cert Let's Encrypt ต่ออายุอัตโนมัติ)
      - [x] กู้คืนจาก backup ได้ — ซ้อมด้วย `restore-db.sh --drill` ต้องกู้ครบทุกตารางโดยไม่แตะฐานจริง
      - [x] สมัครสมาชิกแล้วได้รับอีเมลยืนยันจริงและยืนยันสำเร็จ (`emailVerified = true` ใน production)
            > ✅ **ทดสอบบน production แล้ว 2026-09-17** ด้วย Gmail alias ของเจ้าของระบบ: `POST /api/auth/sign-up/email` → 200
            > + `token: null` (ไม่ auto sign-in) · อีเมลจาก Resend **เข้ากล่องหลัก ไม่ใช่ junk** · ล็อกอินก่อนกดลิงก์ → 403
            > `EMAIL_NOT_VERIFIED` · กดลิงก์แล้ว `emailVerified` เป็น `true` และล็อกอินได้ 200 · ชื่อไทยเก็บครบ 48 ไบต์ UTF-8
            > · ⚠️ กับดักตอนทดสอบ: `curl -d "…ไทย…"` บน Windows ส่ง body เป็น codepage ของ console ไม่ใช่ UTF-8 ชื่อจึงถูกเก็บเป็น
            >   U+FFFD — ต้องเขียน JSON ลงไฟล์ด้วย node แล้ว `--data-binary @file` (ฟอร์มในเบราว์เซอร์ไม่มีปัญหานี้)
            > · บัญชีทดสอบถูกลบทิ้งหลังทดสอบ
            > ⚠️ กับดัก: ถ้าโดเมนผู้ส่งยังไม่มีเรคคอร์ดของตัวเองใน DNS (query แล้วได้ NXDOMAIN) อีเมล
            > จะเข้า junk — ต้องเพิ่ม TXT `v=spf1 include:amazonses.com -all` ที่ host ของโดเมนผู้ส่ง
            > แล้วรอชื่อเสียงโดเมนสะสม
      - [x] เส้นทางอีเมลลืมรหัสผ่าน — `request-password-reset` ต้องตอบ 200 และ Resend รับงานโดยไม่มี error
            > ทดสอบบน production แล้ว (2026-09-04): HTTP 200 และ log ของแอปไม่มีบรรทัด
            > `[mail] ส่งอีเมลตั้งรหัสผ่านใหม่ไม่สำเร็จ` แปลว่า `deliver()` ได้ 2xx จาก Resend
            > credential พร้อมแล้วและพิสูจน์แล้วว่าใช้ได้: ยิง `POST https://api.resend.com/emails` จาก
            > production ตรง ๆ ได้ HTTP 200 + message id · DNS ตรวจจาก 8.8.8.8 ครบ (SPF `-all` ที่
            > `mail.jayjayservices.com`, DKIM `resend._domainkey.mail`, MX return-path, DMARC `p=none`)
            > **ติ๊กไม่ได้จนกว่าจะ merge** — image ที่รันบน production ตอนนี้ยังเป็นตัวเก่าที่
            > `lib/mail.ts` ยัง throw "ยังไม่ได้ต่อ Resend" อยู่
      - [x] deploy ใหม่ไม่มี downtime — blue/green + `nginx -s reload` แบบ graceful
            (วัดจริง 2026-09-04: 36 คำขอ ล้ม 0 ครั้ง ตลอดช่วงสลับสี)
            (วัดระหว่างสลับสี: ทุกคำขอต้องผ่าน ล้ม 0 ครั้ง)
      - [x] backup เก็บนอกเครื่อง — ดึงลงเครื่อง Windows ทุกวัน 20:00 (ข้อจำกัด: เฉพาะตอนเปิดเครื่อง)
      - [x] ทดสอบระบบเต็มรูปแบบบน production: หน้าสาธารณะต้องตอบ 200 ·
            หน้าในระบบต้องเด้งไป `/login?callbackUrl=…` เมื่อยังไม่ล็อกอิน ·
            ล็อกอินแล้วต้องเข้าได้ครบทุกหน้าและ render ภาษาไทยครบ
            > ทดสอบด้วย session จริง (2026-09-04): 16 หน้าตอบ 200 ครบและมีภาษาไทยทุกหน้า —
            > `/`, products, categories, stock-in/out, reports, users, settings, pos ทั้ง 3 หน้า
            > และ mobile-order ทั้ง 5 หน้า · ยังไม่ล็อกอิน → 307 ไป `/login?callbackUrl=…` ทุกหน้า
            หน้าในระบบต้องเด้งไป `/login?callbackUrl=…` เมื่อยังไม่ล็อกอิน ·
            ล็อกอินแล้วต้องเข้าได้ครบทุกหน้า (dashboard, pos, pos/history, pos/closing, products,
            categories, stock-in, stock-out, reports, users, settings + หน้า MJD Mobile Order
            ตาม [§6a](#6a-routes--ui-mjd-mobile-order)) และ render ภาษาไทยครบทุกหน้า

### ✅ Role-Based Permission (F1–F9) — ทำแล้วใน Phase 13 · ขยายครอบ Mobile Order ใน Phase 16
> เดิมคือ "Phase 2.6" ที่ยกออกจาก v1 — กลับมาทำจริงตอน multi-tenant (Phase 13) โดย `Role` อยู่ใต้ `Store` และ `roleId` อยู่ที่
> `StoreMember` (ไม่ใช่ตาราง `user` ตามร่างเดิม) · checklist ด้านล่างคือร่างเดิม — ทุกข้อทำแล้วยกเว้นที่ระบุ

เพิ่มระบบสิทธิ์ผู้ใช้ให้ Better Auth ครอบทุกหน้าที่มีอยู่ในระบบ (F1–F9)

- [x] เพิ่ม schema: `Role`, `RolePermission`, enum `PermissionAction`, enum `ResourceKey`
- [x] ~~เพิ่ม `roleId` ให้ตาราง `user`~~ → `StoreMember.roleId` (บทบาทเป็นของร้าน) ของ Better Auth ผ่าน `additionalFields` แล้ว sync ด้วย
      `npx @better-auth/cli generate`
- [x] migration `add_rbac` (Phase 13) + `add_mobile_order_resources`/`backfill_mobile_order_permissions` (Phase 16)
- [x] Seed บทบาทเริ่มต้น 3 บทบาท: ผู้ดูแลระบบ (Full ทุก resource, `isSystem=true`), ผู้จัดการร้าน, แคชเชียร์
      ตามตารางสิทธิ์เริ่มต้นใน [4. ระบบสิทธิ์ผู้ใช้](#4-ระบบสิทธิ์ผู้ใช้-better-auth--role-based-permission)
- [x] เขียน helper กลาง `requirePermission(resource, action)` เรียกใช้ต้นทุก Server Action ที่มีผลต่อข้อมูล
      (add/edit/delete) ของทุกโมดูล (Products, Categories, Stock In/Out, POS, POS History, POS Closing, Users)
- [x] เพิ่ม page guard ฝั่ง server เช็คสิทธิ์ `VIEW` ก่อน render ทุกหน้า — ไม่ผ่าน → redirect ไปหน้า Access Denied
- [x] Sidebar: กรองเมนูตามสิทธิ์ `VIEW` ของผู้ใช้ที่ login อยู่ (ซ่อนเมนูที่ไม่มีสิทธิ์)
- [x] ปุ่ม เพิ่ม/แก้ไข/ลบ ในทุกหน้าที่มีอยู่แล้ว (Products, Categories, Stock In/Out, POS History) ผูกกับสิทธิ์
      ที่ตรงกันของ resource นั้น (ซ่อน/ปิดใช้งานเมื่อไม่มีสิทธิ์)
- [x] Server actions: `createRole`, `updateRole`, `deleteRole` (block role ที่ `isSystem=true`), `assignUserRole`
- [x] หน้า `/roles` — list บทบาท + ตาราง matrix แก้สิทธิ์ (View/Add/Edit/Delete + ปุ่มลัด Full/Readonly)
- [x] หน้า `/users` — เพิ่มคอลัมน์ Role + dropdown เปลี่ยน role ต่อผู้ใช้
- [x] Sidebar: เพิ่มเมนู "บทบาทและสิทธิ์" (แสดงเฉพาะผู้มีสิทธิ์ `USERS:EDIT`)
- [x] ตรวจสอบ: ผู้ใช้ที่ `roleId=null` เข้าได้เฉพาะ `/settings`; ไม่มีสิทธิ์ View → เมนูหายและเข้า URL ตรงถูก
      block; ไม่มีสิทธิ์ Add/Edit/Delete → เรียก Server Action ตรงถูกปฏิเสธแม้ UI ไม่ได้ซ่อนปุ่ม; ลบ/เปลี่ยน role
      ผู้ดูแลระบบคนสุดท้ายไม่ได้; แก้ชื่อ/ลบบทบาทระบบไม่ได้

### ✅ Phase 6 — MJD Mobile Order: Data Model & Table/Session Core
- [x] Schema: `Table`, `TableSession`, `MenuItem`, `ModifierGroup`, `ModifierOption`, `MobileOrder`,
      `MobileOrderItem`, `QRCode`, `Notification`, `LineNotificationLog`, `StoreSettings`, `Member`,
      `MemberPointTransaction` + ทุก enum ใหม่ + แก้ `Sale` (`channel`, `tableSessionId`)
- [x] Migration: `prisma migrate dev --name add_mobile_order`
- [x] Seed: โต๊ะตัวอย่าง 16 โต๊ะ, เมนูตัวอย่าง 15–20 รายการ (มี featured 6, มี modifier), `StoreSettings` เริ่มต้น
- [x] Server actions หลัก: `openTableSession`, `mergeTables`, `unmergeTables`, `cancelTableSession`
- [x] ตรวจสอบ: เปิด/รวม/ยกเลิกโต๊ะผ่าน server action ได้ครบ ผ่าน `prisma studio`

### ✅ Phase 7 — Staff Table Overview, Notifications & Merge UI
- [x] หน้า `/mobile-order/tables` (grid + filter + 2 จุดเวลาใหม่)
- [x] หน้า `/mobile-order/notifications` (2 จุดเวลาใหม่ + acknowledge)
- [x] Sidebar: เพิ่มกลุ่มเมนู MJD Mobile Order
- [x] ตรวจสอบ: รวมโต๊ะแล้วบิลรวมเข้าโต๊ะหลักถูกต้อง, เวลาเปิดโต๊ะ/นาทีที่เปิดแสดงถูกทั้ง 2 หน้า

> ⚠️ **กับดัก**: อย่าเก็บ "นาทีที่เปิดโต๊ะ" เป็นฟิลด์ที่คำนวณครั้งเดียวตอนสร้างการ์ด — ต้องคำนวณสดจาก `openedAt`
> ทุกครั้งที่ render/refresh มิฉะนั้นตัวเลขจะค้าง

### ⏭️ Phase 8 — Kitchen Ticket Flow (Printer + KDS) & Per-Item Cancel
- [x] พิมพ์ทิกเก็ตครัวได้ทันทีที่ `MobileOrder` ถูกสร้าง — **พิมพ์ผ่านเครื่องพิมพ์ PDF**
      > หน้า `/tickets/[orderId]` เป็นทิกเก็ตขนาดใบเสร็จ · `?auto=1` เปิดกล่องพิมพ์ให้ทันที แล้วเลือก
      > เครื่องพิมพ์เป็น “Microsoft Print to PDF” / “Save as PDF” · ปุ่มอยู่ทั้งบน KDS และหน้ารายละเอียดโต๊ะ
      > ผลการพิมพ์บันทึกที่ `MobileOrder.printedAt` (ประทับครั้งแรกครั้งเดียว ไม่เลื่อนเวลาเมื่อพิมพ์ซ้ำ)
      > **เบราว์เซอร์เป็นตัวสร้าง PDF โดยตั้งใจ** — ไลบรารี PDF ฝั่ง server ต้องฝังฟอนต์ไทยเอง ซึ่งเป็นจุดที่
      > สระ/วรรณยุกต์ลอยบ่อยที่สุด · ไดรเวอร์ ESC/POS เดิมที่ `lib/kitchen-printer.ts` ยังอยู่ครบและ
      > ทำงานทันทีที่ตั้ง `KITCHEN_PRINTER_HOST` (ใช้คู่กันได้ ไม่ใช่ทางเลือกแทนกัน)
      > 🔧 เขียนไดรเวอร์ไว้แล้วที่ `lib/kitchen-printer.ts` (ESC/POS over TCP พอร์ต 9100 + code page ไทย PC874)
      > เปิดใช้ด้วย env `KITCHEN_PRINTER_HOST` · ไม่ตั้ง = ไม่มีเครื่องพิมพ์ ระบบทำงานต่อได้ปกติ
      > **ยังติ๊กไม่ได้เพราะต้องทดสอบกับเครื่องพิมพ์จริงในร้าน** (ผลการพิมพ์บันทึกที่ `MobileOrder.printedAt`)
- [x] หน้า `/mobile-order/kitchen` (KDS 3 คอลัมน์ + ปุ่มเริ่มทำ/เสร็จ)
- [x] Fallback ไม่มี KDS: ปุ่ม "เสิร์ฟอาหารแล้ว" บน `/mobile-order/tables/[tableId]`
- [x] ปุ่มยกเลิกรายการ (เฉพาะ `AWAITING_KITCHEN`) บนหน้ารายละเอียดออร์เดอร์โต๊ะ
- [x] ~~Socket.IO server~~ → **SSE realtime (2026-09-16)** — `lib/realtime.ts` + `/api/events` + `/api/order/[qrToken]/events`
      ดู §6a "Realtime Transport" · polling เดิมใน `auto-refresh.tsx` คงไว้เป็นทางสำรอง
- [x] ตรวจสอบ: ยกเลิกรายการหลังครัวกดเริ่มทำแล้ว → ถูกปฏิเสธเสมอ (ทดสอบ concurrent)
      — `__tests__/integration/order-items.test.ts` ยิงยกเลิกพร้อมกับ "เริ่มปรุง" ต้องสำเร็จฝั่งเดียวเสมอ

> ⚠️ **กับดัก — race condition ยกเลิก vs เริ่มทำ**: ลูกค้า/พนักงานกดยกเลิกรายการ พร้อม ๆ กับครัวกด "เริ่มทำ" บน
> KDS ต้องใช้ conditional update (`UPDATE ... WHERE status='AWAITING_KITCHEN'`) ใน `prisma.$transaction`
> ทั้งสองฝั่ง ไม่ใช่ read-then-write ธรรมดา มิฉะนั้นจะมีโอกาสยกเลิกรายการที่ครัวเริ่มทำไปแล้ว
>
> ⚠️ **กับดัก — WebSocket reconnect**: POS/KDS terminal หลุดเน็ตชั่วคราวต้องมี endpoint REST สำรอง
> (`GET /api/mobile-order/events?since=<lastSeenAt>`) ให้ดึงเหตุการณ์ที่พลาดไปตอนเชื่อมต่อกลับ ห้ามพึ่ง
> WebSocket delivery guarantee อย่างเดียว มิฉะนั้นออร์เดอร์อาจ "หาย" จากมุมมองของ POS

### ✅ Phase 9 — Customer Ordering Flow & QR Code Management
- [x] Route `/order/[qrToken]/*` ทั้งชุด (เมนู, รายละเอียด, ตะกร้า, ยืนยัน, สถานะ)
- [x] หน้า `/mobile-order/qr-codes` (generate ด้วย `qrcode` npm, bulk/individual download+reprint)
- [x] Server actions: `generateQRCode`, `invalidateQRCode`, `reprintQRCode`
- [ ] ตรวจสอบ: สแกนแล้วสั่งอาหารครบ flow ได้จริงบนมือถือ
      > ✅ ทดสอบครบ flow ด้วย integration test (__tests__/integration/customer-order.test.ts) และยิง HTTP
      > ทุกหน้าบนเครื่อง dev แล้ว · **เหลือทดสอบด้วยมือถือจริงที่สแกน QR จากหน้าจอ/กระดาษ**
      > (ต้องตั้ง APP_BASE_URL ให้ชี้โดเมนที่มือถือเปิดได้ก่อน ไม่ใช่ localhost)

> ⚠️ **กับดัก — dynamic QR reuse-after-payment race**: ต้องตรวจ `QRCode.status=ACTIVE` **และ** ไม่มี
> `TableSession` ที่ `OPEN` อยู่ของโต๊ะนั้น ในทรานแซคชันเดียวกันตอนเปิด session ใหม่ — ป้องกันลูกค้า refresh
> หน้า payment-success แล้วดันไปเปิด session ใหม่ซ้ำด้วย token เดิมก่อนพนักงานพิมพ์ใบใหม่ทัน

### ✅ Phase 10 — Payment Integration (PromptPay Webhook + Card/EDC) & Auto-Close
- [x] Route handler รับ webhook จากธนาคาร/PromptPay provider — idempotent ด้วย unique payment reference
      > `POST /api/payments/webhook` · ยืนยันตัวตนด้วย header `x-webhook-secret` เทียบแบบ timing-safe
      > payload เป็นกลาง (`reference` + `sessionId`/`qrToken` + `amount`) ถ้า provider จริงส่งรูปอื่นให้
      > เขียน adapter ที่ไฟล์นี้จุดเดียว
- [x] แก้ enum `PaymentMethod` เพิ่ม `PROMPTPAY`, `CARD` + migration
      > `20260903070000_add_payment` — เพิ่ม `Sale.paymentReference` (unique) และทำให้ `SaleItem` อ้าง
      > ได้ทั้ง `Product` (หน้าร้าน) และ `MenuItem` (Mobile Order) พร้อมชื่อรายการแบบ snapshot ในแถวเอง ·
      > `20260904030000_add_closing_card` — แยกยอดพร้อมเพย์/บัตรออกจากถัง "สแกน QR" ในใบปิดยอด
- [x] Server action `closeTableSessionByPayment` — atomic: สร้าง `Sale`+`SaleItem`, ปิด `TableSession`,
      invalidate DYNAMIC QR, คืนสถานะโต๊ะ
      > ตรรกะจริงอยู่ที่ `lib/close-session.ts` (`closeSessionWithPayment`) ใช้ร่วมกันทั้งฝั่ง webhook และ
      > `confirmMobilePayment` ที่พนักงานกด — เส้นทางเดียวกันเป๊ะ จึงไม่มีทางได้ผลต่างกัน
- [x] หน้าปิดบิล `/mobile-order/tables/[tableId]/billing` (ใบเสร็จ, service charge, ปุ่มยืนยัน Card)
- [x] ตรวจสอบ: บิลจาก mobile order ปรากฏถูกต้องใน `/pos/history`, Dashboard, `/reports`, `/pos/closing`
      — `__tests__/integration/payment.test.ts` (18 เคส) ครอบทั้ง idempotency, ปิดบิลพร้อมกัน, ค่าบริการ,
      invalidate QR, คืนโต๊ะที่รวมไว้ และการปรากฏในทุกหน้ารายงาน

> ⚠️ **กับดัก — webhook ซ้ำ/มาไม่เรียงลำดับ**: bank webhook อาจยิงซ้ำหรือมาช้ากว่าที่คาด ต้อง guard ด้วย
> unique reference ก่อนสร้าง `Sale` มิฉะนั้นจะปิดบิล/สร้างบิลซ้ำ

### ⏭️ Phase 11 — LINE Messaging Integration
- [ ] ต่อ LINE Messaging API SDK, ผูก `lineUserId` ตอนลูกค้าเปิดผ่าน LIFF/LINE
- [ ] ส่ง push 3 จุด (F19) + บันทึก `LineNotificationLog`
- [ ] ตรวจสอบ: ส่งจริง 3 ประเภทสำเร็จ, ส่งไม่สำเร็จไม่กระทบ flow ชำระเงิน

### ✅ Phase 12 — POS Manager Branding Settings & CRM/Membership MVP
- [x] หน้า `/mobile-order/settings` (โลโก้/ปก/ธีม/เมนูแนะนำ/สลับ `hasKDS`/ค่าบริการ/เปิด-ปิดระบบสมาชิก)
- [x] Schema: `Member`, `MemberPointTransaction` (สร้างไว้แล้วตั้งแต่ Phase 6) + server action `registerMember`
      ที่สมัครและให้แต้มในทรานแซคชันเดียว (idempotent ด้วย unique `MemberPointTransaction.saleId`)
      `awardPoints`
- [x] ฟอร์มสมัครสมาชิกบน payment-success (F22) — โผล่เฉพาะร้านที่เปิด `crmEnabled` ไว้
- [x] ตรวจสอบ: สมัคร+ได้แต้มอัตโนมัติถูกต้อง, สลับ `hasKDS` ถูกบล็อกขณะมีโต๊ะเปิดอยู่
      — `__tests__/integration/store-settings.test.ts` (13 เคส)

> ⚠️ **กับดัก — สลับ `hasKDS` กลางไลฟ์**: ถ้าเปลี่ยนขณะมี `TableSession.status=OPEN` อยู่ รายการที่ค้างอยู่
> ระหว่าง `COOKING`/`READY` จะกำพร้า (ไม่มีใครกด "เสิร์ฟอาหารแล้ว" เพราะ UI ไม่มีปุ่มนี้อีก) — ต้อง validate
> ที่ server action `updateStoreSettings` ปฏิเสธการสลับถ้ามี session เปิดอยู่อย่างน้อย 1 โต๊ะ

### ✅ Phase 13 — Multi-tenant: หลายร้านในระบบเดียว (`Store` + `storeId`)
> ✅ **โค้ดและเทสเสร็จแล้ว (2026-09-15)** — `pnpm test` 29 ไฟล์ / 347 เทสเขียวทั้งหมด · `prisma migrate diff` สะอาด ·
> `pnpm lint` มีกฎ `no-restricted-imports` กัน `@/lib/prisma` ใน `app/actions/**` + `lib/queries.ts` แล้ว
> (ยกเว้น 2 จุดที่จงใจ: `profile.ts` ข้อมูลของตัวผู้ใช้ · `switchActiveStore()` ค้นข้ามร้านก่อนสลับ) ·
> **ที่ยังค้าง**: ข้อสุดท้าย "production migrate + smoke test" — ✅ **ซ้อมบนสำเนา production แล้ว (2026-09-15)**
> ด้วย dump `posmobileorderdb-20260914-031701.dump` restore ลง `posmobileorderdb_rehearsal_test` → `migrate deploy`
> ใส่ `add_multi_tenant` เป็น migration เดียวที่ค้าง · `migrate diff` สะอาด · ร้าน `store_default` ถูกสร้างจาก
> `store_settings` · ผู้ใช้เดิม 2 คนเป็นสมาชิก (admin → OWNER พร้อม `role_admin`, system user → STAFF) ·
> `storeId` ว่าง 0 แถวทั้ง 13 ตาราง · จำนวนแถวเท่าเดิม (15 sale / 34 qr_code / 17 payment_intent / 22 notification)
> · **เหลือแค่ merge → CI migrate จริง + smoke test ด้วยการล็อกอินกดจริง** (`pnpm build` ผ่านแล้วเช่นกัน)
>
> 📝 **สิ่งที่ทำต่างจากร่าง (ตัดสินใจระหว่างทำ)**:
> - ไม่มีหน้า `/select-store` — ผู้ใช้ที่อยู่หลายร้านตกไปใช้ร้านแรกโดยอัตโนมัติแล้วสลับผ่านตัวสลับร้านใน topbar ·
>   cookie ที่ชี้ร้านที่ไม่ได้เป็นสมาชิก **ไม่โยน error** แต่ตกไปร้านแรกของตัวเอง (ไม่มีทางได้ร้านนั้น — มีเทสล็อกไว้ที่
>   `__tests__/integration/store-guard.test.ts`) เพราะโยน error จะทำให้ผู้ใช้ที่ถูกถอดจากร้านค้างหน้าเปล่า
> - `Role`/`RolePermission` (§4) ถูกย้ายให้เป็นของร้านไปพร้อมกัน (`Role.storeId`, `StoreMember.roleId` แทน `User.roleId`)
>   เพราะแยกไม่ได้ — บทบาทที่ตั้งในร้าน A ต้องไม่ติดตัวไปร้าน B · OWNER ได้ทุก resource โดยไม่ต้องมี Role
> - เทส isolation จับบั๊กจริงได้ 2 จุดตอนเขียน: `createProduct`/`updateProduct` รับ `categoryId` ของร้านอื่นได้ (FK ไม่รู้ร้าน)
>   และ `markTicketPrinted` ตอบ ok:true กับออร์เดอร์ของร้านอื่น — แก้แล้วทั้งคู่
> - `nextSaleNumber()` ย้ายไป `lib/sale-number.ts` ใช้ร่วมกันทั้ง POS และ Mobile Order · lock key = `(namespace, hashtext(storeId))`
>
> 🧭 **ทิศทางใหม่ (ตัดสินใจ 2026-09-14)**: เปลี่ยนระบบจากร้านเดียวเป็น **แพลตฟอร์มให้ร้านค้าหลายรายสมัครเข้ามา
> ใช้เอง** และรับเงินเข้าบัญชีของตัวเอง · แผนแบ่งเป็น 4 เฟส — **13 แยกข้อมูลตามร้าน (เฟสนี้)** → 14 สมัคร/
> สร้างร้าน/เชิญพนักงาน → 15 ตั้งค่ารับเงินต่อร้าน 3 ระดับ (ก / ก+ / ข) → 16 ระบบสิทธิ์เต็มรูปแบบ (ถ้าต้องการ)
> · เฟส 13 เป็น**ฐานที่ทุกเฟสถัดไปต้องพึ่ง** ไม่ว่าจะเลือกวิธีรับเงินแบบใด
>
> ⚠️ **ปลดล็อกขอบเขตบางส่วนจาก §7**: (1) multi-store ย้ายเข้า scope แล้ว (2) RBAC **ขั้นต่ำ 2 บทบาท
> `OWNER` / `STAFF` ต่อร้าน** ทำในเฟสนี้เพราะแยกไม่ได้จากการมีหลายร้าน (เจ้าของร้านต้องคุมบัญชีรับเงิน/พนักงาน)
> · ตาราง matrix สิทธิ์ราย resource (F10, `Role`/`RolePermission`) **ยังคงถูกพักไว้** ตามหัวข้อ
> "Phase ถัดไป — Role-Based Permission" ไม่เอามาทำปนในเฟสนี้

**การตัดสินใจเชิงสถาปัตยกรรมที่ล็อกแล้ว (ห้ามเปิดคุยใหม่ระหว่างทำ)**
- **ฐานเดียว + คอลัมน์ `storeId`** (shared database, row-level) — ไม่แยก schema/ฐานต่อร้าน เพราะ Prisma/migration/
  blue-green deploy ทั้งหมดออกแบบมาสำหรับฐานเดียว
- เอนทิตีร้านชื่อ **`Store`** — ห้ามใช้ `Member` (นั่นคือ**ลูกค้า**สะสมแต้มของร้าน) และห้ามใช้ `Tenant`
  (ผู้ใช้ไม่รู้จักคำนี้ ข้อความ UI ต้องเป็น "ร้าน")
- `StoreSettings` เลิกเป็น singleton → **1 แถวต่อร้าน** (`id = storeId`, FK unique) — ค่าเริ่มต้นถูกสร้างพร้อมร้าน
  ในทรานแซคชันเดียวกันเสมอ ไม่มีร้านที่ไม่มี settings
- ผู้ใช้ 1 คนอยู่ได้หลายร้านผ่านตารางกลาง `StoreMember` — **ห้ามเพิ่ม `storeId` ลงตาราง `user`** ของ Better Auth
- **ร้านที่กำลังทำงานอยู่ (active store) ผูกกับ session ฝั่งเซิร์ฟเวอร์** (cookie `activeStoreId` ที่ต้องถูกตรวจกับ
  `StoreMember` **ทุกคำขอ** ห้ามเชื่อค่าใน cookie ตรง ๆ) · ไม่ใช้ subdomain ต่อร้านในเฟสนี้ (ต้อง wildcard DNS +
  cert — ยกไปเฟสหลัง)
- **ฝั่งลูกค้าไม่ต้องแก้ URL** — `qrToken` → `QRCode.storeId` เป็นตัวบอกร้านอยู่แล้ว ธีม/ชื่อร้าน/ค่าบริการ
  อ่านจาก `StoreSettings` ของร้านนั้น
- ผู้ดูแลแพลตฟอร์ม (เรา) = `User.isPlatformAdmin` — เป็นคนละแกนกับ `StoreMember.role` และไม่ผูกกับร้านใด

**Schema**
- [x] `Store` — `id`, `slug` (unique, ใช้ใน URL/รายงาน), `name`, `status` enum `StoreStatus {ACTIVE, SUSPENDED, CLOSED}` (CLOSED + `closedAt/closedById/closeReason` เพิ่ม 2026-09-30),
      `createdAt`, `updatedAt`
- [x] `StoreMember` — `userId` FK, `storeId` FK, `role` enum `StoreRole {OWNER, STAFF}`, `createdAt` ·
      `@@unique([userId, storeId])` · **ต้องมี OWNER อย่างน้อย 1 คนต่อร้านเสมอ** (บังคับที่ action ไม่ใช่ DB)
- [x] `User.isPlatformAdmin Boolean @default(false)` ผ่าน `additionalFields` ของ Better Auth
- [x] เพิ่ม `storeId` (FK → Store, NOT NULL, index) ให้ **entity ราก** ที่ถูก query ตามร้านโดยตรง:
      `Product`, `Category`, `StockTransaction`, `Sale`, `CashierClosing`, `Table`, `TableSession`, `MenuItem`,
      `ModifierGroup`, `MobileOrder`, `QRCode`, `Notification`, `StoreSettings`, `Member`, `PaymentIntent`
      · entity ลูกไม่ต้องมี (`SaleItem`, `MobileOrderItem`, `ModifierOption`, `MemberPointTransaction`,
      `LineNotificationLog`) — เข้าถึงผ่านพ่อแม่ที่มี `storeId` เสมอ
- [x] **แก้ unique ให้เป็นต่อร้าน** (จุดที่พลาดแล้วร้าน B สร้างข้อมูลไม่ได้เพราะชนกับร้าน A):

      | เดิม | ใหม่ |
      |---|---|
      | `Product.sku @unique` | `@@unique([storeId, sku])` |
      | `Category.name @unique` | `@@unique([storeId, name])` |
      | `Sale.saleNumber @unique` | `@@unique([storeId, saleNumber])` — เลขบิลเริ่ม `INV-000001` ใหม่ทุกร้าน |
      | `Table.code @unique` | `@@unique([storeId, code])` |
      | `Member.phone @unique` | `@@unique([storeId, phone])` — ลูกค้าคนเดียวเป็นสมาชิกได้หลายร้าน แต้มไม่รวมกัน |
      | `CashierClosing @@unique([cashierId, closingDate])` | `@@unique([storeId, cashierId, closingDate])` |
      | `QRCode.token`, `PaymentIntent.ref1`, `Sale.paymentReference`, `PaymentIntent.transactionId` | **คง global unique** — เป็นตัวที่เดินทางออกนอกระบบ (URL / ธนาคาร) ต้องหาร้านกลับได้จากค่าเดียว |

- [x] **Migration เขียน SQL เอง** ตามกับดัก `@@map` ใน `CLAUDE.md` ห้ามให้ Prisma generate: (1) สร้าง `store`
      แถวแรกจาก `store_settings.store_name` เดิม (`slug = 'default'`) (2) เพิ่มคอลัมน์ `store_id` แบบ nullable →
      backfill ทุกตารางด้วย id นั้น → `SET NOT NULL` (3) drop unique เดิม + สร้าง unique ใหม่ตามตาราง
      ข้างบน (4) สร้าง `store_member` ให้ผู้ใช้ทุกคนที่มีอยู่เป็น `OWNER` ของร้านแรก (5) ปิดท้ายด้วย
      `prisma migrate diff --exit-code` ต้อง `No difference detected.`

**Guard และการเข้าถึงข้อมูล**
- [x] `requireStore()` ใน `lib/session.ts` คืน `{ user, storeId, role }` — ตรวจ session → อ่าน `activeStoreId` →
      ยืนยันว่ามี `StoreMember` แถวนั้นและ `Store.status = ACTIVE` → ไม่ผ่านโยน `UNAUTHENTICATED`/`NO_STORE`
      · **ทุก Server Action ที่แตะข้อมูลร้านเปลี่ยนจาก `requireUser()` เป็น `requireStore()`** (ปัจจุบัน 15 ไฟล์)
      · `requireUser()` เหลือใช้เฉพาะหน้าที่เป็นของ "ตัวผู้ใช้" ไม่ใช่ของร้าน (`/settings` โปรไฟล์/เปลี่ยนรหัสผ่าน)
- [x] `requireOwner()` = `requireStore()` + `role === OWNER` — ใช้กับ: ตั้งค่าร้าน (`updateStoreSettings`),
      จัดการพนักงาน, และทุกอย่างในเฟส 15 ที่แตะบัญชีรับเงิน
- [x] `requirePlatformAdmin()` — ไว้ให้เฟส 14 (`/admin/*`) · เฟสนี้แค่มี helper + เทส
- [x] **ชั้นกันลืม `where: { storeId }`** — Prisma Client Extension `forStore(storeId)` ใน `lib/db.ts` ที่ inject
      `storeId` เข้า `where` ของทุก `find*/update*/delete*/count/aggregate` และเข้า `data` ของ `create*` ให้กับ
      model ที่มีคอลัมน์นี้ · `lib/queries.ts` และ action ทั้งหมดต้องเรียกผ่าน `db.forStore(storeId)` ไม่ใช่
      `prisma` ตรง ๆ · ชื่อ `prisma` ที่ import ตรงให้เหลือเฉพาะ: auth, health, webhook (ก่อนรู้ร้าน), และ
      สคริปต์ · เพิ่ม ESLint rule `no-restricted-imports` กัน `@/lib/prisma` ใน `app/actions/**` และ
      `lib/queries.ts`
- [x] **raw SQL 12 จุดต้องเติม `WHERE store_id = ${storeId}` ด้วยมือ** (extension ช่วยไม่ได้): `lib/queries.ts`
      (8 จุด), `lib/close-session.ts` (2), `app/actions/products.ts` `nextSku()` (1), `app/actions/sales.ts`
      `nextSaleNumber()` (1) — ไล่ด้วย `grep -rn '\$queryRaw\|\$executeRaw'` ตอนปิดเฟส
- [x] **advisory lock ต้องเป็นต่อร้าน**: `SALE_NUMBER_LOCK` ตอนนี้เป็น key เดียวทั้งระบบ → ทุกร้านต่อคิวออกเลขบิล
      ร่วมกัน · เปลี่ยนเป็น `pg_advisory_xact_lock(hashtext(${storeId}))` ทั้งใน `lib/close-session.ts` และ
      `app/actions/sales.ts` (ใช้ helper เดียวกัน) · `nextSku()` ก็ต้องกรองร้าน
- [x] ฝั่งลูกค้า `/order/[qrToken]/*` และ `/api/order/[qrToken]/*`: หา `storeId` จาก `QRCode` ครั้งเดียวต้นทาง แล้ว
      ส่งต่อ — `(customer)/layout.tsx` อ่าน `StoreSettings` ของร้านนั้น (สี/ชื่อ/โลโก้/ค่าบริการ/`crmEnabled`)
- [x] Webhook SCB `/api/payments/webhook/scb/[secret]`: หาร้านจาก `PaymentIntent.ref1` แล้วปิดบิลใต้ร้านนั้น ·
      credential ของ SCB **ยังอยู่ใน env ชุดเดียวในเฟสนี้** (ทุกร้านที่เปิด SCB ใช้ Biller ID เดียวกัน = ยังเป็น
      ร้านของเราเท่านั้น) — แยกต่อร้านในเฟส 15
- [x] `proxy.ts`: ผู้ใช้ที่ล็อกอินแล้วแต่ไม่มี `StoreMember` เลย → ส่งไป `/no-store` (หน้าบอกว่ายังไม่ได้อยู่ในร้านใด
      รอเชิญ) · หน้าเลือกร้าน `/select-store` เมื่ออยู่หลายร้านและยังไม่ได้เลือก · เฟส 14 จะเปลี่ยน `/no-store`
      เป็น onboarding สร้างร้าน
- [x] `StoreSettings` เลิกอ้าง `id: "default"` ทุกจุด (ปัจจุบัน ~10 จุดในโค้ด/เทส) → อ่านด้วย `storeId` เสมอ

**UI ฝั่งพนักงาน**
- [x] Topbar: ชื่อร้านที่ทำงานอยู่ + ตัวสลับร้าน (โผล่เฉพาะเมื่ออยู่ >1 ร้าน) · สลับ = ตั้ง cookie ใหม่ +
      `router.refresh()`
- [x] `/users` → กลายเป็น "พนักงานในร้าน" (รายการ `StoreMember` ของร้านที่ทำงานอยู่) · คอลัมน์บทบาทแสดง
      `OWNER`/`STAFF` แทน "ยังไม่กำหนดสิทธิ์" · OWNER เปลี่ยนบทบาท/ถอดพนักงานได้ · ถอด OWNER คนสุดท้ายไม่ได้
- [x] ปุ่ม/เมนูที่ต้องเป็น OWNER (ตั้งค่าร้าน, พนักงาน) ซ่อนจาก STAFF — แต่ **action ถูกกันที่ `requireOwner()`
      อยู่แล้ว** UI แค่ไม่ให้งง
- [x] Seed/สคริปต์: `pnpm db:seed` สร้างร้านตัวอย่าง 2 ร้านเพื่อให้เทสข้ามร้านมีข้อมูลจริง ·
      `pnpm db:create-user` รับ `--store <slug>` และ `--role OWNER|STAFF` (ค่าเริ่มต้น: ร้านแรก, OWNER)

**การทดสอบ (กติกาโปรเจกต์: แตะเงิน/สต็อกต้องมีเทส — เฟสนี้แตะทุกอย่าง)**
- [x] `__tests__/integration/tenant-isolation.test.ts` — สร้างร้าน A/B พร้อมข้อมูลครบทุก entity แล้วยืนยันว่า
      **ทุกฟังก์ชันใน `lib/queries.ts`** เรียกใต้ร้าน A ได้ 0 แถวของ B และ**ทุก Server Action** ที่รับ id
      ของ B ตอบ `ok: false` ข้อความ "ไม่พบข้อมูล" (ไม่ใช่ 500 และไม่ใช่สำเร็จ) — ใช้ตารางชื่อฟังก์ชัน +
      `it.each` เพื่อให้เพิ่ม query ใหม่แล้วเทสฟ้องถ้าลืมใส่ในตาราง
- [x] เลขบิลต่อร้าน: ร้าน A และ B ออก `INV-000001` ได้พร้อมกัน · ภายในร้านเดียวยิง checkout 8 บิลพร้อมกัน
      ยังต้องได้เลขเรียงไม่มีช่องว่าง (เทสเดิมย้ายมาใส่ `storeId`)
- [x] กันขายเกินสต็อกแบบ concurrent (กติกาข้อ 4) และยกเลิกรายการ vs ครัวเริ่มทำ (ข้อ 7) **ยังผ่านเหมือนเดิม**
      หลังใส่ `storeId` — เทสเดิม 18 ไฟล์ต้องเขียวทั้งหมด
- [x] `requireStore()`: cookie ชี้ร้านที่ไม่ได้เป็นสมาชิก → ปฏิเสธ · ร้าน `SUSPENDED` → ปฏิเสธ · STAFF เรียก action
      ของ OWNER ตรง ๆ → ปฏิเสธ
- [x] Webhook: `ref1` ของร้าน A ปิดบิลได้เฉพาะโต๊ะของร้าน A และบิลออกใต้ `storeId` ของ A
- [x] ตรวจสอบปิดเฟส: ✅ `pnpm test` เขียวทั้งหมด · ✅ `prisma migrate diff --exit-code` สะอาด · ✅ `grep` raw SQL ครบ
      (12 จุด — อยู่ที่ `lib/queries.ts` 8, `lib/sale-number.ts` 2, `app/actions/products.ts` 1, `app/api/health` 1) ·
      ✅ ไม่มี `prisma.` ตรง ๆ เหลือใน `app/actions/**` และ `lib/queries.ts` (ESLint บังคับ) · ✅ ซ้อม migrate บนสำเนา production ผ่าน · ✅ `pnpm build` ผ่าน ·
      ✅ **production migrate จริงแล้ว 2026-09-15 (PR #1, merge `80a05cb`)** — backup ก่อน merge `posmobileorderdb-20260915-131801.dump`
      (VPS + `D:\MJD_Backup`) · CI ผ่าน 3 job · ตรวจในฐานจริง: `add_multi_tenant` applied, `store_default` ACTIVE, admin = OWNER,
      `storeId` ว่าง 0 แถว, 15 sale / 34 qr_code / 17 payment_intent เท่าเดิม · container `app-blue` รัน image ใหม่
      (มี route `no-store` และโค้ด `forStore`) · log ไม่มี error · หน้า public ตอบถูก (`/login` 200, หน้า staff 307 → login,
      `/order/<token ปลอม>/menu` แสดง "ไม่พบ QR Code นี้") · **smoke test แบบล็อกอินกดจริงเป็นของเจ้าของระบบ** (ไม่มี credential ใน CI)

> ⚠️ **กับดักที่คาดไว้**
> - **ลืม `where: { storeId }` จุดเดียว = ร้านหนึ่งเห็นบิล/ลูกค้าของอีกร้าน** — เป็นเหตุการณ์ระดับ "ต้องแจ้งลูกค้า"
>   ไม่ใช่บั๊กธรรมดา · ถึงมี extension ก็ต้องมีเทส isolation ครอบ**ทุก** query เพราะ raw SQL และ `include`
>   ซ้อนลึกหลุดจาก extension ได้
> - `findUnique` ด้วย id ที่รับจากผู้ใช้: `prisma.sale.findUnique({ where: { id } })` — ถ้า `id` เป็นของร้านอื่น
>   จะเจอแถวนั้นทันที · **ต้องเปลี่ยนเป็น `findFirst({ where: { id, storeId } })`** ทุกจุดที่ id มาจากภายนอก
> - cookie `activeStoreId` เป็นข้อมูลจากเบราว์เซอร์ = ไม่น่าเชื่อถือ ต้องตรวจกับ `StoreMember` ทุกครั้ง
>   ห้าม cache ผลข้ามคำขอ (ถอดพนักงานแล้วต้องมีผลทันที)
> - advisory lock key เดิมเป็นค่าคงที่ — ถ้าลืมแก้ ร้านทั้งหมดจะต่อคิวออกเลขบิลผ่าน lock เดียว ช้าลงตามจำนวนร้าน
>   และเทสเลขบิลต่อร้านจะไม่จับได้ (ยังถูกต้องแค่ช้า) — ต้องรีวิวด้วยตา
> - migration เฟสนี้แตะ ~15 ตารางบน production ที่มีข้อมูลจริง → ต้อง `pg_dump` ก่อน และซ้อมรันบนสำเนาฐาน
>   production ในเครื่องก่อน merge · ห้าม merge วันที่ร้านเปิดขายอยู่
> - `Member.phone` เลิก unique ทั้งระบบ → ฟอร์มสมัครสมาชิกบน `pay/success` ต้องรู้ `storeId` จาก session
>   ของโต๊ะ ไม่ใช่จาก cookie พนักงาน (ลูกค้าไม่มี cookie นั้น)

### 🔨 Phase 14 — Onboarding: สมัคร/สร้างร้าน/เชิญพนักงาน + ผู้ดูแลแพลตฟอร์ม + ค่าใช้งานแบบต่ออายุ
> **แบ่งเป็น 3 PR ตามลำดับ (ตัดสินใจ 2026-09-15 หลัง Phase 13 ขึ้น production)** — แต่ละก้อน migrate production
> แยกรอบตามกติกา (pg_dump + ซ้อมบนสำเนา): **14a Onboarding** (กำลังทำ) → **14b Subscription** → **14c Brand**
> · 14b/14c แตะเงินจึงต้องมีเทส concurrent · 14c พึ่ง 14b (จ่ายรวม batch)
> · **14a ขึ้น production แล้ว 2026-09-15 (PR #2)** — `SIGNUP_OPEN=true` ตั้งบน VPS แล้ว
> · **14b ขึ้น production แล้ว 2026-09-15 (PR #3)** — migration `add_store_subscription` (additive + backfill
>   ร้านเดิม + seed แพ็กเกจ) · env ใหม่ตอน deploy: `PLATFORM_PROMPTPAY_ID`, `CRON_SECRET` + รัน `ops/install-cron.sh` ใหม่

#### ✅ 14a — Onboarding: สมัครเอง / สร้างร้าน / เชิญพนักงาน / ผู้ดูแลแพลตฟอร์ม (ไม่แตะเงิน)

**Schema**
- [x] `StoreInvite` — `id`, `storeId` FK (Cascade), `email` (lower-case), `role StoreRole @default(STAFF)`,
      `tokenHash String @unique` (SHA-256 ของ token ดิบ — **ไม่เก็บ token ดิบ** เพราะลิงก์เชิญคือ credential ชั่วคราว),
      `expiresAt` (7 วัน), `acceptedAt?`, `acceptedById?`, `revokedAt?`, `invitedById`, `createdAt` ·
      `@@index([storeId])`, `@@index([email])` · เพิ่มใน `STORE_SCOPED_MODELS` ของ `lib/db.ts`
- [x] migration `add_store_invite` เขียน SQL เอง (additive อย่างเดียว) → `migrate diff --exit-code` สะอาด

**เปิดสมัคร**
- [x] env ใหม่ `SIGNUP_OPEN=true` → ใครก็สมัครได้ (allowlist `SIGNUP_ALLOWED_*` ยังทำงานเมื่อตั้งไว้และ
      `SIGNUP_OPEN` ไม่ใช่ `true`) · ไม่ตั้งอะไรเลย = ปิดสมัครเหมือนเดิม (ปลอดภัยต่อ production ที่ยังไม่ตั้ง)
      · ปลอดภัยแล้วเพราะ Phase 13: ผู้สมัครใหม่ไม่มี `StoreMember` → เห็นได้แค่ `/no-store`/`/onboarding`/`/settings`
      ไม่ได้เป็นพนักงานร้านใครอีกต่อไป (comment เตือนเดิมใน `lib/auth.ts` ต้องแก้ตาม)

**สร้างร้าน (`/onboarding`)**
- [x] action `createStore(formData)` — `requireUser()` (ยังไม่มีร้าน) → zod: ชื่อร้าน 2–60 ตัว, slug `^[a-z0-9-]{3,30}$`
      (auto จากชื่อฝั่ง client แก้ได้ · สงวน `default`, `admin`, `api`, `order`), สีธีม hex 6 หลัก →
      `provisionStore(tx, { ownerUserId })` + **ข้อมูลตัวอย่างในทรานแซคชันเดียว**: โต๊ะ `T1`–`T4` (+ QR static),
      เมนูตัวอย่าง 3 รายการปักหมุด `isFeatured` (MenuItem ไม่มีหมวด — หมวดเป็นของ Product) → ตั้ง cookie `activeStoreId` → `/` · slug ซ้ำ → `ok:false`
      "slug นี้ถูกใช้แล้ว" · ผู้ใช้เป็น OWNER ได้หลายร้าน (ทางที่ spec แนะนำสำหรับหลายสาขาก่อนมี Brand)
- [x] `/no-store` เคส `NO_STORE` → ปุ่มหลัก "สร้างร้านของคุณ" ไป `/onboarding` (เคส `STORE_SUSPENDED` คงเดิม) ·
      ตัวสลับร้านใน topbar เพิ่มรายการ "＋ สร้างร้านใหม่"

**เชิญพนักงาน**
- [x] `lib/mail.ts` ฟังก์ชันที่ 3 `sendStoreInviteMail(to, { storeName, inviterName, url })` — กติกาอีเมลเดิมทุกข้อ
      (inline style, คืน `MailResult`, **ห้าม log ลิงก์บน production**)
- [x] `inviteMember(formData)` — `requireOwner()` → zod อีเมล + role → อีเมลนั้นเป็นสมาชิกอยู่แล้ว → `ok:false` ·
      มีคำเชิญค้างของอีเมลเดิม → ออก token ใหม่ทับ (revoke ใบเก่า) · สร้างแถว + ส่งอีเมล · ส่งไม่สำเร็จ → แถวยังอยู่
      คืน `ok:true` พร้อมข้อความเตือน + ลิงก์คัดลอกให้เจ้าของส่งเอง (เฉพาะ dev/`skipped`) ·
      `revokeInvite(formData)` — `requireOwner()`, ตั้ง `revokedAt`
- [x] `acceptInvite(formData)` — `requireUser()` → หา invite ด้วย `tokenHash` ผ่าน `prisma` ตรง (ยังไม่รู้ร้าน — เหมือน
      webhook) → ตรวจ: ไม่หมดอายุ, ไม่ถูก revoke, **อีเมลผู้ใช้ที่ล็อกอินต้องตรงกับอีเมลในคำเชิญ** → ผูก `StoreMember`
      (upsert) + `acceptedAt` ด้วย **`updateMany where acceptedAt: null, revokedAt: null`** (กติกาข้อ 7 —
      กดรับ 2 ครั้งพร้อมกันผ่านครั้งเดียว) → ตั้ง cookie ไปร้านนั้น
- [x] หน้า public `/invite/[token]` (เพิ่ม `ALWAYS_PUBLIC_PREFIXES` ใน `proxy.ts`): แสดงชื่อร้าน/ผู้เชิญ/อีเมล ·
      ยังไม่ล็อกอิน → ปุ่ม "สมัคร"/"เข้าสู่ระบบ" พา token ไปด้วย (`?invite=`) แล้วกลับมาหน้านี้ · ล็อกอินแล้ว → ปุ่ม
      "เข้าร่วมร้าน" เรียก `acceptInvite` · หมดอายุ/ถูกยกเลิก/อีเมลไม่ตรง → ข้อความไทยอธิบาย ไม่ใช่ 500
- [x] `/users` (OWNER): ฟอร์มเชิญ (อีเมล + บทบาท) + ตาราง "คำเชิญที่รอตอบรับ" (อีเมล/บทบาท/หมดอายุ/ปุ่มยกเลิก) ·
      query `listPendingInvites(storeId)`

**ผู้ดูแลแพลตฟอร์ม**
- [x] `/admin/stores` — `requirePlatformAdmin()` ที่ต้นหน้า (ไม่ผูกกับร้าน ทำงานได้แม้ admin ไม่มี `StoreMember`) ·
      ตาราง: ชื่อ/slug/สถานะ/สมาชิก/จำนวนบิล/ยอดขายรวม/สร้างเมื่อ · **อ่านอย่างเดียว ไม่แก้ข้อมูลในร้าน** ·
      query `listStoresForAdmin()` อยู่ใน **`lib/admin-queries.ts`** (ไฟล์ใหม่ — ชั้นอ่านของแพลตฟอร์มที่ค้นข้ามร้านโดยตั้งใจ)
      แยกจาก `lib/queries.ts` เพื่อไม่ต้องยกเว้น ESLint และไม่ให้ตาราง isolation ต้องมีข้อยกเว้น
- [x] `setStoreStatus(formData)` — `requirePlatformAdmin()` → `ACTIVE`/`SUSPENDED` · ระงับแล้ว `requireStore()`
      ปฏิเสธทันทีในคำขอถัดไป (มีอยู่แล้วจาก Phase 13) · ระงับร้านที่ตัวเองเป็นสมาชิกได้ (ไม่มีข้อยกเว้น)
- [x] sidebar หมวด "แพลตฟอร์ม" เห็นเฉพาะ `isPlatformAdmin` (layout อ่านจาก DB เพราะ session ของ Better Auth ไม่มีฟิลด์นี้)
      · สคริปต์ `pnpm db:set-platform-admin <email> [--off]` — ไม่มี UI ตั้งโดยตั้งใจ (สิทธิ์ข้ามทุกร้าน)

**เทส**
- [x] `onboarding.test.ts`: สร้างร้านครบชุด (Store/Settings/Role 3/StoreMember OWNER/โต๊ะ 4/QR 4/เมนู 3) ในครั้งเดียว ·
      slug ซ้ำ → `ok:false` แถวไม่เพิ่ม · slug สงวน → `ok:false` · ผู้ใช้เดิมสร้างร้านที่ 2 ได้และเป็น OWNER ทั้งสอง ·
      ยังไม่ล็อกอิน → `ok:false`
- [x] `store-invite.test.ts`: STAFF เชิญไม่ได้ · เชิญอีเมลที่เป็นสมาชิกแล้ว → `ok:false` · เชิญซ้ำ → ใบเก่าถูก revoke ·
      รับด้วย token ผิด/หมดอายุ/ถูกยกเลิก/อีเมลไม่ตรง → `ok:false` ไม่มี `StoreMember` · รับสำเร็จ → STAFF + `acceptedAt` ·
      **รับพร้อมกัน 2 ครั้ง → สำเร็จ 1** · token ดิบไม่อยู่ในฐาน (มีแต่ hash)
- [x] `platform-admin.test.ts`: ไม่ใช่ admin → `ok:false` · ระงับแล้ว `requireStore()` ของสมาชิกร้านนั้นโยน
      `STORE_SUSPENDED` · ปลดระงับกลับมาใช้ได้ · `listStoresForAdmin()` เห็นทุกร้านพร้อมตัวเลขถูก
- [x] เติม `tenant-isolation.test.ts`: `listPendingInvites` ในตาราง query · `revokeInvite` ด้วย id ของร้าน B →
      `ok:false` · `inviteMember`/`acceptInvite`/`createStore`/`setStoreStatus` ในรายการที่ไม่มี foreign id

#### ✅ 14b — ค่าใช้งานแบบต่ออายุ (Store Subscription) — ขึ้น production แล้ว 2026-09-15 (PR #3)
> กติกา/schema/ตารางราคา/หน้าจอ/เทส อยู่ในหัวข้อ "ค่าใช้งานแบบต่ออายุ" ด้านล่าง · **การตัดสินใจเพิ่มตอนเริ่มทำ (ล็อกแล้ว 2026-09-15)**:
> 1. **ร้านที่มีอยู่ก่อน migration** (ร้าน `default` และร้านที่สร้างไว้ก่อน deploy 14b) → backfill เป็นแถว `StoreSubscription`
>    `kind=CUSTOM, paymentMethod=FREE, amount=0, periodEnd=2099-12-31, note="ร้านเดิมก่อนระบบค่าใช้งาน"` + `tableLimit=120` (XL)
>    — ledger อธิบายได้ว่าทำไมไม่หมดอายุ ไม่ใช่ค่า magic · ผู้ดูแลเปลี่ยนทีหลังได้ผ่าน `setTableLimit`/`voidSubscription`
> 2. **ร้านใหม่หลังจากนี้**: `Store.planExpiresAt = null` = **ยังไม่มีแพ็กเกจ → ขายไม่ได้** จนกว่าจะกรอกเลขพร้อมเพย์รับสิทธิ์ทดลอง
>    7 วัน (tier S) หรือจ่าย · หน้า `/onboarding` สร้างเสร็จพาไป `/billing` ทันที พร้อมแบนเนอร์บอกชัด
> 3. **เลขพร้อมเพย์ของร้าน** เก็บที่ `StoreSettings.promptPayId` (normalize เป็นตัวเลขล้วน) ตั้งแต่ 14b เพราะสิทธิ์ทดลองผูกกับมัน
>    — Phase 15 จะย้ายเข้า `StorePaymentConfig` (ย้ายคอลัมน์ ไม่ใช่ออกแบบใหม่)
> 4. **เตือน 7/3/1 วัน**: แบนเนอร์คำนวณสดใน layout ฝั่งพนักงาน + อีเมลถึง OWNER ทุกคนผ่าน route
>    `GET /api/cron/plan-expiry/[secret]` (env `CRON_SECRET`) ที่ `ops/install-cron.sh` ยิงวันละครั้ง — แอปไม่มี scheduler ในตัว ·
>    dedupe ด้วย `Store.expiryNoticeLevel` (0/7/3/1 — รีเซ็ตเป็น 0 เมื่อต่ออายุ)
> 5. **รับเงินค่าใช้งาน**: QR พร้อมเพย์ของแพลตฟอร์มจาก env `PLATFORM_PROMPTPAY_ID` (ใช้ `buildPromptPayPayload()` เดิม) + เลขอ้างอิง
>    `SUB-XXXXXX` ให้ใส่ในบันทึกโอน → ผู้ดูแลกดยืนยันพร้อมกรอกเลขอ้างอิงธนาคาร (`paymentReference` unique) · ตรวจสลิปอัตโนมัติรอ Phase 15
> 6. **guard หมดอายุ** = `requireSellingStore()` ใหม่ (ไม่แก้ `requireStore()` — reports/settings/history ต้องเข้าได้) โยน `STORE_EXPIRED`
>    ใช้กับ `createSale` (POS), `openTableSession` ทั้งพนักงาน/ลูกค้า, `submitOrder` · ลูกค้าเห็น "ร้านปิดรับออเดอร์ชั่วคราว" ·
>    โต๊ะที่เปิดอยู่แล้วตอนหมดอายุยังเช็กบิล/จ่าย/ปิดบิลได้ (ไม่ใช่การขายใหม่)
> 7. `TrialClaim` **ไม่อยู่ใน `STORE_SCOPED_MODELS`** โดยตั้งใจ — ต้องเห็นข้ามร้านเพื่อกันใช้สิทธิ์ซ้ำ · เขียน/อ่านเฉพาะใน `claimTrial()` และ
>    `lib/admin-queries.ts`

#### ✅ 14c — ร้านหลายสาขา (`Brand`) — ขึ้น production แล้ว 2026-09-16 (PR #4)
> รายละเอียดอยู่ในหัวข้อ "ร้านหลายสาขา" ด้านล่าง · **การตัดสินใจเพิ่มตอนเริ่มทำ (ล็อกแล้ว 2026-09-16)**:
> 1. **1 บัญชี = 1 แบรนด์** — ลดคำถาม "แบรนด์ไหน" ในทุกฟอร์ม (schema รองรับหลายแบรนด์ต่อคนอยู่ แต่ action `createBrand` ปฏิเสธใบที่สอง)
> 2. **ตรรกะสิทธิ์ย้ายไป `lib/store-context.ts` (`loadStoreContext()`)** — ทั้ง `lib/session.ts` และ mock ของเทสเรียกตัวเดียวกัน
>    เจ้าของแบรนด์ได้ OWNER ทุกสาขา (`memberships[].viaBrand = true`) แม้มีแถว `StoreMember` เป็น STAFF ก็ยังได้ OWNER ·
>    `switchActiveStore` ใช้ตัวเดียวกันตรวจ · `StoreContext.brand = { id, name, isOwner } | null`
> 3. **ดึงร้านเข้าแบรนด์ได้เฉพาะร้านที่ตัวเองเป็น OWNER ด้วยแถว `StoreMember`** และยังไม่มี `brandId` (`updateMany where brandId: null`
>    = ด่านกันสองแบรนด์แย่งร้านเดียวกัน) · ไม่มี detach/ย้ายแบรนด์ในเฟสนี้ · ลบแบรนด์ = `Store.brandId` SET NULL สาขาไม่หาย
> 4. **ใบจ่ายรวม = model `SubscriptionBatch` แยกหัวใบ** (ไม่ใช่แค่คอลัมน์ `batchId`) เพราะ `StoreSubscription.paymentReference` unique
>    ต่อแถว แต่โอนครั้งเดียวครอบหลายสาขา → เลขธนาคารอยู่ที่หัวใบ แถวลูกเป็น null · เลขอ้างอิงใบ `BAT-XXXXXX` (แถวลูกยังมี `SUB-` ของตัวเอง)
>    · แถวที่มี `batchId` ยืนยัน/ยกเลิกรายแถวไม่ได้ (ทั้ง `confirmSubscription`, `voidSubscription` ตอน PENDING, `cancelPendingRequest`)
>    · ยืนยัน = updateMany หัวใบ where PENDING + นับแถวลูกที่ปิดได้ต้องครบ ไม่งั้น rollback ทั้งใบ · ใบ PAID ถอยรายสาขาผ่าน `voidSubscription` เดิม
> 5. **คัดลอกเมนู = `MenuItem` + `ModifierGroup`/`ModifierOption` เท่านั้น** — `Category` ในร่างเดิมเป็นหมวดของ**สินค้าคลัง** (`Product`)
>    ไม่เกี่ยวกับเมนู จึงไม่คัดลอก · คัดลอกเฉพาะ `isActive` · ชื่อซ้ำที่ปลายทาง "ข้าม" (เรียกซ้ำได้) · `isFeatured` ไม่ติดไป (เพดาน 6 เป็นของแต่ละสาขา)
>    · `imageUrl` คัดลอกเป็นข้อความ ไม่ก๊อปปี้ไฟล์ · ใช้ได้ทั้ง `copyMenuFromStore` (ปลายทาง = ร้านที่ทำงานอยู่) และ `createStore` (`copyMenuFromStoreId`
>    แทนเมนูตัวอย่าง 3 รายการ) — ต้นทางต้องเป็นร้านที่ผู้ใช้เป็น OWNER (นับที่ได้จากแบรนด์ด้วย)
> 6. **รายงานรวม `/brand/reports`** วน `getSalesReport()` + `getOpenSessionCount()` ต่อ storeId แล้วรวมในโค้ด — ไม่มี query ข้ามร้านใหม่ตามร่าง
> 7. **`lib/brand-queries.ts` + `app/actions/brand.ts` = ที่ค้นข้ามร้านแห่งที่ 4** (กติกาข้อ 5) — ขอบเขตคือ `brand.ownerId = userId` เสมอ
> 8. migration `20260916100000_add_brand_and_subscription_batch` additive ล้วน ไม่มี backfill (ร้านเดิม `brandId = NULL`) ·
>    เทส `__tests__/integration/brand.test.ts` 21 เทสครอบทุกข้อในร่าง + concurrent ยืนยันใบ 5 ครั้งผ่าน 1 · `resetDb()` เพิ่ม `subscription_batch`/`brand`
> 9. **deploy แล้ว 2026-09-16**: backup `posmobileorderdb-20260916-113807.dump` → ซ้อม migrate deploy บนสำเนา (diff สะอาด) → merge PR #4
>    → CI migrate + สลับ green → blue → ตรวจ `.next/server/app/(staff)/(app)/brand` ในคอนเทนเนอร์มีจริง · ไม่มี env ใหม่

---

**ร่างเดิมของ 14b/14c (คงไว้เป็นสัญญา ลงรายละเอียดเพิ่มตอนเริ่มแต่ละก้อน):**
- [x] **ร้านหลายสาขา (`Brand`)** — ✅ **ขึ้น production แล้ว 2026-09-16 (14c, PR #4)** · ตัดสินใจ 2026-09-14: **1 สาขา = 1 `Store` เสมอ** (เมนู/โต๊ะ/QR/tier/รายงาน
      แยกกันโดยธรรมชาติ สาขาเล็กจ่าย S สาขาใหญ่จ่าย L) · `Brand` เป็นแค่ชั้นบาง ๆ ครอบด้านบนเพื่อลดงานซ้ำของเจ้าของ
      **ไม่ใช่ที่เก็บข้อมูลขาย** — ห้ามย้าย `Table`/`MenuItem`/`Sale` ขึ้นไปอยู่ระดับ Brand
      - Schema: `Brand` (`id`, `name`, `ownerId` FK → User, `createdAt`) · `Store.brandId String?` (optional —
        ร้านสาขาเดียวไม่ต้องมี Brand) · **เจ้าของ Brand = OWNER ของทุก Store ใต้ Brand โดยอัตโนมัติ** (บังคับที่
        `requireStore()`: ถ้า `user.id === store.brand.ownerId` → role OWNER แม้ไม่มีแถว `StoreMember`) ·
        พนักงานยังผูกรายสาขาผ่าน `StoreMember` เหมือนเดิม
      - **คัดลอกเมนูข้ามสาขา** (`copyMenuFromStore(sourceStoreId)` — ต้องเป็น OWNER ทั้งสองร้าน): คัดลอก `MenuItem` +
        `ModifierGroup`/`ModifierOption` + `Category` เป็น**สำเนาอิสระ** แล้วแต่ละสาขาแก้ราคา/ซ่อนรายการ/เพิ่มเมนูเฉพาะ
        สาขาได้เอง · **ไม่ทำ "เมนูกลาง sync อัตโนมัติ" ในเฟสนี้** — ต้องมี override ราคา/ความพร้อมขายต่อสาขาซึ่งซับซ้อน
        รอร้านจริงร้องขอ · ตอนสร้างสาขาใหม่ใต้ Brand ถามว่า "คัดลอกเมนูจากสาขาไหน" ทันที
      - **รายงานรวมแบรนด์** `/brand/reports` (เจ้าของ Brand): ยอดขาย/จำนวนบิลรายสาขาเทียบกัน + ยอดรวม — **อ่านอย่างเดียว**
        query เดิมใน `lib/queries.ts` เรียกซ้ำต่อ `storeId` แล้วรวมในโค้ด ไม่เขียน query ข้ามร้านใหม่ (กัน isolation รั่ว)
      - **จ่ายค่าใช้งานใบเดียว**: `/brand/billing` เลือก tier + ระยะเวลาให้หลายสาขาในครั้งเดียว → สร้าง `StoreSubscription`
        แถวละสาขา (`status = PENDING`) ผูกกัน `batchId` เดียว → QR ยอดรวมใบเดียว → ผู้ดูแลยืนยันครั้งเดียวทั้ง batch
        (ทรานแซคชันเดียว) · แต่ละสาขาเลือก tier ต่างกันได้ในใบเดียวกัน · ไม่มีส่วนลดหลายสาขาในเฟสนี้
      - สลับสาขาเร็ว: ตัวสลับร้านใน topbar (Phase 13) จัดกลุ่มตาม Brand
      - **ยังไม่ทำ**: สมาชิก/แต้มร่วมข้ามสาขา (`Member` ยังผูกรายสาขาตาม §7), เมนูกลาง sync, โอนโต๊ะ/พนักงานข้ามสาขา,
        ย้าย `Store` ระหว่าง Brand
      - เทส: เจ้าของ Brand เข้าสาขาใต้ Brand ได้เป็น OWNER โดยไม่มี `StoreMember` · เจ้าของ Brand A เข้าสาขาของ
        Brand B ไม่ได้ · คัดลอกเมนูแล้วแก้ราคาที่สาขาปลายทางไม่กระทบต้นทาง · ยืนยัน batch ครึ่งเดียวไม่ได้ (ทั้งหมดหรือไม่เลย)
- [x] **ค่าใช้งานแบบต่ออายุ (Store Subscription)** — ✅ **โค้ด+เทสเสร็จ 2026-09-15 (14b)** · เก็บเงินร้านเป็น "วัน" ต่ออายุล่วงหน้าได้ มีส่วนลดจูงใจ
      ให้ซื้อนาน และ**เก็บประวัติเรตทุกครั้งที่เปลี่ยน** (ตัดสินใจ 2026-09-14)

      **กติกา**
      - หน่วยขั้นต่ำ = **1 วัน = 10 บาท** (`BASE_RATE_PER_DAY`) · แพ็กเกจมาตรฐาน 6 แบบ: 7 · 15 · 30 วัน · 3 · 6 · 12 เดือน
        (นับเป็นวัน 90/180/365) — แพ็กเกจยาวขึ้น = ส่วนลดมากขึ้น · ราคาสุทธิเป็นบาทเต็มเสมอ
      - **ต่ออายุแบบต่อท้าย (stack)**: `periodStart = max(now, Store.planExpiresAt)` → จ่ายล่วงหน้าไม่เสียวันที่เหลือ
      - **หมดอายุ = อ่านได้ ขายไม่ได้**: `requireStore()` โยน `STORE_EXPIRED` ให้ทุก action ที่สร้าง/แก้ข้อมูลขาย
        (เปิดโต๊ะ, checkout POS, รับออเดอร์ลูกค้า) · หน้า reports/history/settings ยังเข้าได้ · ฝั่งลูกค้าสแกน QR เห็น
        "ร้านปิดรับออเดอร์ชั่วคราว" ไม่ใช่ error · ไม่มี grace period แต่**เตือนล่วงหน้า 7 / 3 / 1 วัน** (แบนเนอร์ +
        อีเมลถึง OWNER ผ่าน `lib/mail.ts`)
      - **ทดลองใช้ 7 วัน — ผูกกับพร้อมเพย์ของร้าน ไม่ใช่กับอีเมล** (ตัดสินใจ 2026-09-14 หลังพบว่าอีเมลสร้างใหม่ได้
        ไม่จำกัด): สิทธิ์ทดลองเริ่มนับ**ต่อเมื่อร้านกรอกเลขพร้อมเพย์/บัญชีรับเงินแล้ว** (ต้องกรอกอยู่แล้วเพื่อรับเงินลูกค้า
        ใน Phase 15) และ **1 เลขพร้อมเพย์ = ทดลองได้ครั้งเดียวตลอดกาล** · บันทึกที่ `TrialClaim` (`promptPayIdHash`
        unique, `claimedAt`, `storeId`) — **ไม่ลบแม้ร้านถูกลบ** เลขเดิมโผล่อีก = ไม่ได้ทดลอง ต้องจ่าย · แถวทดลองบันทึกเป็น
        `StoreSubscription` `kind = TRIAL`, `amount = 0`, tier S · ไม่ทำชั้นกันอื่น (จำกัดฟีเจอร์/บล็อกอีเมลชั่วคราว)
        จนกว่าจะเห็นสถิติสมัครซ้ำจริง
      - **ราคาคิดตามจำนวนโต๊ะ (tier) × จำนวนวัน** (ตัดสินใจ 2026-09-14 หลังพบว่าไม่จำกัดโต๊ะ = ร้านหลายสาขาแจ้งสาขาเดียว
        แล้วเพิ่มโต๊ะไม่จำกัดได้): เราไม่ต้องรู้ว่าร้านมีกี่สาขา — **โต๊ะทุกตัวที่มีอยู่ต้องอยู่ในเพดานของ tier ที่จ่าย**
        · เพดานบังคับที่ `createTable` (นับ `Table` ที่ยังใช้งานของร้าน ≥ `Store.tableLimit` → `ok:false`
        "แพ็กเกจของร้านรองรับได้ N โต๊ะ อัปเกรดได้ที่หน้า ค่าใช้งาน") ภายใต้ advisory lock ต่อร้าน กันสร้างพร้อมกันทะลุเพดาน
        · รวมโต๊ะ (merge) ไม่นับเป็นสร้าง · ลบโต๊ะแล้วสร้างใหม่ได้แต่ QR บนโต๊ะนั้นต้องพิมพ์ใหม่ (แรงเสียดทานธรรมชาติ)
        · ร้านที่มีหลายสาขาจริง แนะนำให้ "สร้างร้านเพิ่ม" (ผู้ใช้เป็น OWNER ได้หลายร้าน — รายงาน/QR แยกกันอยู่แล้ว)
      - **อัปเกรด tier กลางทาง**: จ่ายส่วนต่าง `(rateใหม่ − rateเดิม) × วันที่เหลือ` ไม่มีส่วนลด ปัดขึ้นเป็นบาทเต็ม
        บันทึกเป็นแถว `kind = UPGRADE` (`periodStart = now`, `periodEnd = วันหมดอายุเดิม` ไม่ยืดวัน) →
        `Store.tableLimit` เปลี่ยนทันทีที่ยืนยันจ่าย · **ดาวน์เกรดตอนต่ออายุ**ได้เฉพาะเมื่อโต๊ะที่ใช้อยู่ ≤ เพดานใหม่
        ไม่งั้นปฏิเสธพร้อมบอกจำนวนโต๊ะที่ต้องลบก่อน
      - ใครจ่ายอย่างไร: **Phase 14 = โอนเข้าพร้อมเพย์ของแพลตฟอร์ม แล้วผู้ดูแลกดยืนยัน** (แถว `PENDING → PAID`)
        · Phase 15 ค่อยต่อ "ตรวจสลิปอัตโนมัติ" (ก+) ให้ร้านต่ออายุเองได้โดยไม่ต้องรอเรา — ใช้ตัวตรวจสลิปตัวเดียวกับ
        ที่ร้านใช้รับเงินลูกค้า

      **Schema**
      - `SubscriptionPlan` — `id`, `code` (เช่น `S-D7`, `M-M3`, `TRIAL`, `CUSTOM`), `name`, `tier` enum `{S, M, L, XL}`,
        `tableLimit Int`, `durationDays Int`, `ratePerDay Decimal(8,2)`, `discountPercent Decimal(5,2)`,
        `price Decimal(10,2)` (สุทธิ ตั้งตรง ๆ ไม่คำนวณ), `isActive`, `sortOrder`, `version Int`,
        `supersededById String?`, `createdAt`, `createdById`
        · **append-only เหมือน `StockTransaction`**: แก้ราคา/เพดานโต๊ะ = สร้างแถว version ใหม่ + ตั้ง `supersededById`
        และ `isActive=false` ให้แถวเก่า **ห้าม UPDATE แถวเดิม** — นี่คือ "ประวัติเรต" ที่ตรวจย้อนหลังได้ว่าวันไหนขายเรตไหน
        · `@@unique([code, version])`
      - `StoreSubscription` (ledger การต่ออายุ — append-only) — `id`, `storeId`, `planId` (FK ไป version ที่ใช้จริง),
        `kind` enum `{RENEWAL, UPGRADE, TRIAL, CUSTOM}`, **snapshot ตัวเลข ณ ตอนซื้อ**: `tier`, `tableLimit`, `days`,
        `ratePerDay`, `discountPercent`, `listPrice`, `amount`, `periodStart`, `periodEnd`, `status` enum
        `{PENDING, PAID, VOID}`, `paymentMethod` enum `{TRANSFER, PROMPTPAY, FREE}`, `paymentReference String? @unique`
        (กันยืนยันซ้ำ), `paidAt`, `confirmedById`, `createdById`, `note`, `createdAt`
        · ยกเลิกรายการที่ PAID ไปแล้ว = สร้างแถว `VOID` ชดเชย ไม่ลบ
      - `TrialClaim` — `id`, `promptPayIdHash String @unique` (SHA-256 ของเลขที่ normalize แล้ว ไม่เก็บเลขดิบ),
        `storeId`, `claimedAt` · **ไม่มี FK cascade** — ร้านถูกลบแถวนี้ต้องอยู่
      - `Store.planExpiresAt DateTime?` + `Store.tableLimit Int` — denormalized จากแถว `PAID` ล่าสุด ·
        **อัปเดตในทรานแซคชันเดียวกับการยืนยันจ่ายเสมอ** (กติกาเดียวกับ `product.quantity` ↔ `StockTransaction`)

      **ตารางแพ็กเกจเริ่มต้น (seed — แก้ได้ที่ `/admin/plans` แต่จะกลายเป็น version ใหม่)**

      tier กำหนดเรตต่อวัน · ระยะเวลากำหนดส่วนลด · ราคาสุทธิ = ปัดเป็นเลขกลม (ตั้งตรง ๆ ในแถว ไม่คำนวณสด)

      | tier | เพดานโต๊ะ | เรต/วัน | 7 วัน | 15 วัน | 30 วัน | 3 เดือน (90) | 6 เดือน (180) | 1 ปี (365) |
      |---|---|---|---|---|---|---|---|---|
      | **S** | ≤ 12 | 10 | **70** | **145** | **280** | **800** | **1,500** | **2,800** |
      | **M** | ≤ 30 | 20 | **140** | **290** | **560** | **1,600** | **3,000** | **5,600** |
      | **L** | ≤ 60 | 35 | **245** | **505** | **980** | **2,800** | **5,250** | **9,800** |
      | **XL** | ≤ 120 | 60 | **420** | **870** | **1,680** | **4,800** | **9,000** | **16,800** |
      | ส่วนลดตามระยะ | | | 0% | ~3% | ~7% | ~11% | ~17% | ~23% |
      | TRIAL | ≤ 12 | 0 | 7 วัน — ครั้งเดียวต่อพร้อมเพย์ | | | | | |
      | CUSTOM | ตาม tier ปัจจุบัน | เรตของ tier | n วัน × เรต ไม่มีส่วนลด — เฉพาะผู้ดูแลแพลตฟอร์ม (ชดเชย/ปรับวัน) | | | | | |

      เกิน 120 โต๊ะ = ติดต่อเรา (ไม่มีในระบบ ผู้ดูแลใช้ CUSTOM + ตั้ง `tableLimit` เอง)

      **หน้าจอ**
      - ฝั่งร้าน `/billing` (OWNER เท่านั้น): วันหมดอายุ + นับถอยหลัง · **โต๊ะที่ใช้อยู่ / เพดาน** · เลือก tier แล้วเห็น
        การ์ดระยะเวลา 6 ใบโชว์ราคาสุทธิ/ส่วนลด/เฉลี่ยต่อวัน · ปุ่ม "อัปเกรดตอนนี้" โชว์ส่วนต่างที่ต้องจ่ายสำหรับวันที่เหลือ ·
        กดเลือก → ได้ QR พร้อมเพย์ของแพลตฟอร์ม + เลขอ้างอิง → สถานะ "รอผู้ดูแลยืนยัน" · ตารางประวัติทุกแถว (kind/tier/วัน/ยอด)
      - ฝั่งแพลตฟอร์ม `/admin/stores`: คอลัมน์ "หมดอายุ", "โต๊ะ/เพดาน" + ตัวกรอง "ใกล้หมด ≤ 7 วัน / หมดแล้ว / โต๊ะเต็มเพดาน" ·
        `/admin/stores/[id]`: ledger ต่ออายุ, ปุ่มยืนยัน `PENDING` (ใส่ `paymentReference`), เติมวัน CUSTOM, ตั้ง
        `tableLimit` พิเศษ, ระงับร้าน · `/admin/plans`: รายการ version ทั้งหมด (active/superseded) + ฟอร์มออก version ใหม่
      - Server actions: `requestRenewal(planCode)` / `requestUpgrade(tier)` (OWNER), `confirmRenewal(id, reference)` /
        `voidRenewal(id, reason)` / `grantCustomDays(storeId, days, note)` / `setTableLimit(storeId, n, note)`
        (ผู้ดูแลแพลตฟอร์ม), `publishPlanVersion(...)` (ผู้ดูแลแพลตฟอร์ม)

      **สิ่งที่ทำต่างจากร่าง (14b — ตัดสินใจระหว่างทำ)**
      - guard หมดอายุคือ `requireSellingStore()` ตัวใหม่ + `guardAction(..., { selling: true })` สำหรับ POS — **ไม่แก้ `requireStore()`**
        (reports/history/settings/ปิดบิลโต๊ะที่เปิดอยู่ยังใช้ได้) · ฝั่งลูกค้า `resolveCustomerSession` คืน `STORE_EXPIRED`
        เฉพาะเมื่อไม่มี session เปิดอยู่ (โต๊ะที่กินอยู่ต้องเช็กบิล/จ่ายได้ต่อ) · `submitOrder` ถูกกัน แต่ `callStaff`/`requestBill` ไม่กัน
      - แถว VOID ที่ถอยรายการ PAID ใช้ตัวเลข**ติดลบ** (amount/listPrice/days) เพื่อให้ยอดรวมใน ledger ถูกโดยไม่ต้องกรอง ·
        แถวเดิมยัง PAID และมี `reversal` ชี้กลับ · query "แพ็กเกจที่มีผล" = แถว PAID ล่าสุดที่ `reversal = null`
      - `setTableLimit` บันทึกเป็นแถว CUSTOM 0 วัน (amount 0) เพื่อให้ ledger บอกได้ว่าใครตั้งเพดานพิเศษเมื่อไหร่ทำไม
      - ช่วงเวลาของ RENEWAL คำนวณ**ตอนยืนยัน** (stack จาก `planExpiresAt` ณ เวลานั้น) ไม่ใช่ตอนขอ — แถว PENDING เก็บค่าชั่วคราวไว้ก่อน
      - ร้านมีคำขอ PENDING ได้ครั้งละ 1 ใบ (ต้องยกเลิกก่อนขอใหม่) — กันโอนซ้อนแล้วจับคู่เลขอ้างอิงผิด
      - เรตต่อวันของ tier ที่ใช้คิดส่วนต่างอัปเกรดมาจาก `TIER_SPEC` ใน `lib/subscription.ts` (ค่าอ้างอิงเดียวกับตารางราคา)
      - `lib/subscription.ts` ถูก Client Component import → hash อยู่ `lib/subscription-hash.ts` (node:crypto ไม่มีในเบราว์เซอร์)
      - แพ็กเกจอ่านผ่าน `lib/plan-queries.ts` (ข้อมูลอ้างอิงของแพลตฟอร์ม ไม่มี storeId) · ledger ต่อร้านใน `lib/queries.ts` ผ่าน `forStore`
      - env ใหม่ `PLATFORM_PROMPTPAY_ID`, `CRON_SECRET` (ประกาศใน `docker-compose.prod.yml` แล้ว) · cron
        `ops/plan-expiry-cron.sh` ถูกเพิ่มใน `ops/install-cron.sh` (09:10 ทุกวัน) — **ต้องรัน `bash ops/install-cron.sh` บน VPS อีกครั้ง**

      **เทส (แตะเงิน → ต้องมี)** — ✅ 2026-09-15: `subscription.test.ts` unit 24 · `billing.test.ts` 24 · `table-limit.test.ts` 5 · tenant-isolation 100
      - stack ถูกต้อง: ต่ออายุตอนเหลือ 10 วัน ด้วย S-D30 → หมดอายุ +40 วัน ไม่ใช่ +30
      - ร้านหมดอายุ: `openTableSession` / `checkout` / `createMobileOrder` ตอบ `ok:false` ข้อความไทย ส่วน `getReports`
        ยังอ่านได้
      - **เพดานโต๊ะ**: tier S มี 12 โต๊ะแล้ว `createTable` ตอบ `ok:false` · ยิง `createTable` พร้อมกัน 5 คำขอตอนมี 10 โต๊ะ
        → ผ่านแค่ 2 · merge ไม่ติดเพดาน · ลบ 1 แล้วสร้างใหม่ได้
      - **อัปเกรดกลางทาง**: S→M เหลือ 20 วัน → ส่วนต่าง (20−10)×20 = 200 บาท · `tableLimit` เป็น 30 ทันทีที่ยืนยัน ·
        `planExpiresAt` ไม่เปลี่ยน · ดาวน์เกรด M→S ตอนมี 20 โต๊ะ → ปฏิเสธพร้อมบอกว่าต้องลบ 8 โต๊ะ
      - **ทดลองครั้งเดียว**: พร้อมเพย์เดิมสร้างร้านที่ 2 → ไม่ได้ TRIAL · ลบร้านแรกแล้วสมัครใหม่ด้วยเลขเดิม → ยังไม่ได้ ·
        เลขเดียวกันเขียนต่างรูปแบบ (`081-234-5678` / `0812345678` / `+66812345678`) ต้อง hash ตรงกัน
      - ยืนยันซ้ำด้วย `paymentReference` เดิม → ไม่เพิ่มวันซ้ำ (unique)
      - แก้ราคา/เพดานแพ็กเกจหลังร้านซื้อไปแล้ว → แถว `StoreSubscription` เดิมตัวเลขไม่เปลี่ยน และ plan version เก่ายังอ้างได้
      - `voidRenewal` แถว PAID → `planExpiresAt`/`tableLimit` ถอยกลับถูกต้องและแถวเดิมยังอยู่
      - ยืนยัน 2 คำขอพร้อมกันกับแถว PENDING เดียว → ผ่านแค่ 1 (`updateMany` + `where: { status: 'PENDING' }`
        กติกาเดียวกับข้อ 7)

### 🔨 Phase 15 — ตั้งค่ารับเงินต่อร้าน 3 ระดับ (ก / ก+ / ข)
> ตัดสินใจแล้วว่า**ไม่ใช้ payment gateway แบบโอนต่อ (marketplace)** เพราะค่าธรรมเนียม/รอบโอน
> ไม่เหมาะกับร้านเป้าหมาย — เงินต้องเข้าบัญชีร้านโดยตรงทุกระดับ
> **แบ่งเป็น 3 PR เหมือน Phase 14 (ตัดสินใจ 2026-09-16)**: **15a = ก** (ทำได้ทันที ไม่พึ่งของภายนอก — ✅ **ขึ้น production แล้ว
> 2026-09-16, PR #6**) → **15b = ก+** (ต้องเลือกผู้ให้บริการตรวจสลิป + API key ก่อน) →
> **15c = ข** (ต้อง credential SCB ต่อร้าน / ผล partner program) · **15b โค้ด+เทสเสร็จ 2026-09-16 ด้วยผู้ให้บริการจำลอง (mock)
> — เปิดใช้จริงเมื่อได้ API key** · **15c ขึ้น production แล้ว 2026-09-16 (PR #12) — ทดสอบจริงได้ด้วยร้าน default (ย้าย credential จาก env เข้าฐาน)**
> · **Phase 15 ปิดครบทั้งสามก้อนแล้ว** — ที่เหลือคือขั้นเปิดใช้ซึ่งต้องการ API key (15b) และการย้าย credential + สลับ URL ในพอร์ทัล SCB (15c)
>
> **การตัดสินใจตอนทำ 15a (ล็อกแล้ว 2026-09-16)**:
> 1. `StoreSettings.promptPayId` **ย้ายคอลัมน์** ไป `StorePaymentConfig.promptPayId` (migration backfill แล้วค่อย DROP —
>    Prisma ร่างเป็น DROP เฉย ๆ ห้ามใช้) · `claimTrial()` เขียนลงตารางใหม่ · `TrialClaim` ไม่เปลี่ยน
> 2. **ก่อน 15a ทุกร้านออก QR ของร้าน default** (env `PROMPTPAY_ID`/`SCB_*` เป็นระดับแพลตฟอร์ม) = ลูกค้าร้านอื่นจ่ายเข้า
>    บัญชีร้าน default — 15a ปิดบั๊กนี้: `getStorePaymentProfile(storeId)` ใน `lib/payment-methods.ts` เป็นกติกาเดียว
>    (`qrAvailable`/`autoSettle`) · `isQrPaymentAvailable()` + `isPromptPayConfigured()` + env `PROMPTPAY_ID` ถูกถอด ·
>    `buildPromptPayPayload(amount, promptPayId)` **ไม่มี default จาก env** อีกแล้ว
> 3. migration ตั้ง `paymentMode = SCB_BILLER` ให้ร้าน slug `default` เท่านั้น (Biller ID ใน env เป็นของร้านนี้) ร้านอื่น
>    เป็น `PROMPTPAY_DIRECT` · ใน 15a โหมด SCB ยังใช้ credential จาก env ของแพลตฟอร์ม จึง**ตั้งได้เฉพาะผู้ดูแลแพลตฟอร์ม**
>    (`setStorePaymentMode` ใน `app/actions/admin.ts` · ต้อง `isScbConfigured()` ก่อน) — เจ้าของร้านเลือกได้แค่ ก ·
>    ร้านที่อยู่โหมด SCB บันทึกเลขพร้อมเพย์สำรองได้ (fallback ตอนธนาคารล่ม → พนักงานกดยืนยัน) แต่สลับโหมดเองไม่ได้
> 4. `PROMPTPAY_SLIP` มีใน enum แล้วแต่ทั้งเจ้าของและผู้ดูแลยังเลือกไม่ได้ (รอ 15b) · ถ้าถูกตั้งไว้จะทำงานเหมือน DIRECT
> 5. `accountName`/`bankAccountNumber` เก็บไว้ก่อน (ไว้เทียบผู้รับตอนตรวจสลิป 15b) ยังไม่ถูกใช้
> 6. เทส `__tests__/integration/payment-config.test.ts` (10) + unit `payment-methods.test.ts` เขียนใหม่รอบ `resolvePaymentProfile()`
>    + `tenant-isolation` seed `StorePaymentConfig` ทั้งสองร้าน · **ตอน deploy**: ไม่มี env ใหม่ · ถอด `PROMPTPAY_ID` ออกจาก
>    compose แล้ว · migration แตะ `store_settings` (DROP คอลัมน์) → `pg_dump` + ซ้อมบนสำเนาก่อน (ซ้อมแล้ว 2026-09-16 diff สะอาด)

#### ✅ 15a — ก พร้อมเพย์ตรงต่อร้าน (ขึ้น production แล้ว 2026-09-16, PR #6)
- [x] `Store.paymentMode` enum `{PROMPTPAY_DIRECT, PROMPTPAY_SLIP, SCB_BILLER}` + `StorePaymentConfig`
      (เลขพร้อมเพย์, เลขบัญชี/ชื่อบัญชีไว้เทียบผู้รับ · credential SCB ต่อร้าน**เข้ารหัส**ด้วย key ใน env → 15c)
      — แก้ได้เฉพาะ OWNER (`updatePaymentConfig` · การ์ด "การรับเงินจากลูกค้า" บน `/mobile-order/settings`)
- [x] **ก — พร้อมเพย์ตรง**: ย้าย `PROMPTPAY_ID` จาก env → ต่อร้าน · พนักงานกดยืนยัน (flow เดิม) · ค่าเริ่มต้นของทุกร้าน
- [x] `lib/payment-provider/` → interface กลางเลือกตาม `Store.paymentMode` (`getStorePaymentProfile()`) · หน้า `pay` +
      `pay/promptpay` ฝั่งลูกค้าใช้โหมดของร้านเจ้าของ QR · `isScbConfigured()` ยังอ่าน env (15c เลิก)
- [x] ผู้ดูแลแพลตฟอร์มตั้งโหมดให้ร้านที่ `/admin/stores/[id]` (`setStorePaymentMode`)

#### ✅ 15b — ก+ ตรวจสลิปอัตโนมัติ — ขึ้น production แล้ว 2026-09-16 (PR #10 · โค้ดรออยู่แบบปิด — เปิดใช้จริงเมื่อได้ API key แล้วตั้ง `SLIP_PROVIDER` บน VPS)
> **การตัดสินใจ (ล็อกแล้ว 2026-09-16)**:
> 1. **interface กลาง `lib/slip-provider/`** สลับผู้ให้บริการด้วย env `SLIP_PROVIDER=mock|easyslip|slipok` + `SLIP_API_KEY` (+ `SLIP_API_BRANCH_ID`
>    เฉพาะ SlipOK) — adapter ของ EasySlip/SlipOK เขียนตามเอกสารสาธารณะ **ยังไม่ได้ทดสอบกับ key จริง** ต้องลองด้วยสลิปจริง 1 บาทตอนเปิดใช้
>    · **mock** ใช้พัฒนา/เทสโดยไม่เสียโควตา: รับ payload `MOCK|transRef|ยอด|เลขผู้รับ|นาทีก่อน` (transRef ขึ้นต้น DOWN = ล่ม, DUP = ซ้ำ)
>    ปฏิเสธสลิปจริงทุกใบ · **ห้ามตั้ง mock บน production**
> 2. **key เป็นของแพลตฟอร์ม โควตารวมทุกร้าน** รวมในค่าใช้งานรายวัน (~0.3 บาท/บิล เล็กเทียบ 10–60 บาท/วัน) — ไม่ให้ร้านกรอก key เอง
> 3. เบราว์เซอร์ลูกค้าอ่าน mini-QR บนสลิปเองด้วย `jsqr` (dynamic import · ย่อรูป ≤ 1600px · ลองกลับสี) ส่งเฉพาะ payload — **ไม่อัปโหลดรูป**
>    (`components/customer/slip-upload.tsx` โผล่ใต้ QR บน `pay/promptpay` เฉพาะร้านโหมด `PROMPTPAY_SLIP` ที่ตั้ง provider แล้ว)
> 4. **ด่าน 4 ชั้นใน `lib/slip-settle.ts`** (`verifySlipAndSettle`): ① ผู้รับ = บัญชีร้าน (`maskedAccountMatches` — ผู้ให้บริการปิดบางหลัก
>    เทียบจากท้าย ต้องเปิดเผย ≥ 4 หลัก · proxy↔พร้อมเพย์ / account↔เลขบัญชี ผ่านคู่ใดคู่หนึ่ง) ② ยอด ≥ บิลปัจจุบัน (เช็คก่อน + `verifiedAmount`
>    ใน `closeSessionWithPayment` เช็คซ้ำในทรานแซคชัน) ③ `Sale.paymentReference = "SLIP:<transRef>"` unique — เช็คก่อนเสียโควตา ·
>    สลิปที่ปิดโต๊ะอื่นแล้วใช้ซ้ำไม่ได้ · ส่งซ้ำโต๊ะเดิม/หลังปิดแล้ว = idempotent ④ เก่ากว่า `SLIP_MAX_AGE_MINUTES` (30) ไม่รับ
> 5. ไม่ผ่าน → **ไม่ปิดบิล**: ยอดขาด / ผ่านแต่ปิดบิลไม่ได้ → `Notification CHECK_BILL` ให้พนักงานพร้อมตัวเลข+transRef · ผู้ให้บริการล่ม →
>    บอกลูกค้าให้แจ้งพนักงาน (ตกไปโหมด ก) · ไม่มีการโพล/ลองใหม่เอง
> 6. เจ้าของร้านเลือกโหมด ก+ ได้เองที่ตั้งค่าร้านเมื่อแพลตฟอร์มตั้ง `SLIP_PROVIDER` แล้ว (ผู้ดูแลก็ตั้งให้ได้) · โหมดนี้ต้องมีเลขพร้อมเพย์
> 7. เทส `payment-slip.test.ts` 10 (สำเร็จ/โอนเกิน/ซ้ำ+ข้ามโต๊ะ/ผู้รับผิด/ปิดบางหลัก/ยอดขาด→แจ้ง/เก่า/ล่ม+ขยะ/โหมดไม่ใช่/แยกร้าน) + unit
>    `slip-qr.test.ts` 6 · **ตอน deploy**: ไม่ต้องมี env — ไม่ตั้ง = โหมด ก+ ปิด ระบบเหมือนเดิมทุกประการ · ไม่มี migration
- [x] **ก+ — พร้อมเพย์ตรง + ตรวจสลิปอัตโนมัติ**: หน้า `pay/promptpay` เพิ่ม "แนบสลิป" → อ่าน QR บนสลิป**ฝั่ง
      เบราว์เซอร์** (ไม่อัปโหลดรูป) → action `verifySlipAndSettle()` เรียก API ตรวจสลิป (เลือกผู้ให้บริการ: SlipOK /
      EasySlip — ขอราคาเทียบก่อน) → เทียบ 4 เงื่อนไข: ผู้รับตรงบัญชีร้าน · ยอด ≥ บิล · รหัสอ้างอิงไม่เคยใช้
      (`Sale.paymentReference` unique) · เวลาไม่เกิน N นาที → `closeSessionWithPayment()` ตัวเดิม ·
      API ล่ม → ตกไปปิดมือแบบ ก
#### ✅ 15c — ข SCB Biller ต่อร้าน — ขึ้น production แล้ว 2026-09-16 (PR #12 · ร้าน default ยังใช้ env ผ่าน fallback — รอย้าย credential + ทดสอบ 1 บาท)
> **การตัดสินใจ (ล็อกแล้ว 2026-09-16)**:
> 1. credential อยู่ใน `StorePaymentConfig.scb*` — `scbApiKeyEnc`/`scbApiSecretEnc` เข้ารหัส **AES-256-GCM** ด้วย env ใหม่ `PAYMENT_CONFIG_KEY`
>    (`lib/secret-box.ts` · รูปแบบ `v1.<iv>.<tag>.<ct>` base64url · ถอดไม่ได้ = ถือว่าไม่มี ห้ามเดา · **เปลี่ยนกุญแจ = ทุกร้านกรอกใหม่**) ·
>    `scbApiBase` (production/sandbox) · `scbBillerId` · `scbRef3Prefix` · `scbWebhookToken` (unique, สุ่มครั้งแรก) · `scbVerifiedAt` ·
>    `scbTestRef1`/`scbTestStartedAt` · migration additive ไม่มี backfill
> 2. **`lib/payment-provider/scb.ts` รับ `ScbCredentials` เป็นพารามิเตอร์ทุกฟังก์ชัน ไม่มี default จาก env** · token cache แยกตาม
>    application key · `scbCredentialsFromEnv()` = ของแพลตฟอร์ม (ต้องครบ 5 ค่า) · `lib/scb-store.ts` `getStoreScb(storeId)` เป็นจุดเดียว
>    ที่ตัดสินว่าเรียกธนาคารในนามใคร: **ของร้านที่ผ่านการทดสอบแล้ว** → ไม่งั้น env ของแพลตฟอร์ม (fallback ร้าน default) → ไม่งั้น null
>    · `allowUnverified` ใช้ได้เฉพาะปุ่มทดสอบ
> 3. **webhook 2 ปลายทางใช้ตัวจัดการเดียว `lib/scb-webhook.ts`**: เดิม `/scb/[secret]` (แพลตฟอร์ม รับทุกร้าน — ยังทำงานคู่กันจนกว่า
>    ร้าน default จะย้ายเสร็จ) และใหม่ `/scb/store/[token]` ซึ่ง**บังคับ intent.storeId = ร้านเจ้าของ token** (webhook ร้าน A ปิดบิล
>    ร้าน B ไม่ได้ — ปฏิเสธก่อนถามธนาคาร) · `verifyAndSettleIntent` ถามธนาคารด้วย credential ของร้านเจ้าของ intent
> 4. **ทดสอบการเชื่อมต่อ**: `startScbConnectionTest` ออก QR 1 บาทด้วย credential ของร้าน (ref1 ขึ้นต้น `T` 12 ตัว เก็บที่ `scbTestRef1`
>    ไม่ใช่ PaymentIntent เพราะไม่มีโต๊ะ) → callback เข้า URL ต่อร้าน → `inquireBillPayment` ด้วย credential ของร้าน → ยอด ≥ 1 →
>    ประทับ `scbVerifiedAt` (updateMany where scbTestRef1) · หน้าตั้งค่าโพล `getScbTestStatus` ไม่เกิน 2 นาที · **ผ่านแล้วเท่านั้น**
>    เจ้าของถึงเลือกโหมด `SCB_BILLER` เองได้ (`updatePaymentConfig`) · แก้ credential ตัวใดตัวหนึ่ง = ต้องทดสอบใหม่
> 5. ร้านที่ผู้ดูแลตั้ง SCB ให้ด้วย env (default) ยังเปลี่ยนโหมดเองไม่ได้จนกว่าจะมีของตัวเองที่ verified · ผู้ดูแลตั้งโหมดได้เมื่อ
>    `isStoreScbReady(storeId)` (ของร้าน verified หรือ env ครบ) · ถอด SCB ออก = กลับเป็นพร้อมเพย์ตรงทันที
> 6. sandbox ของ SCB ไม่ยิง callback → ปุ่มทดสอบยืนยันได้จริงเฉพาะ production · **แผนพิสูจน์ด้วยเงินจริง**: deploy (fallback env
>    ทำให้ร้าน default ไม่สะดุด) → กรอก credential ของ default ในหน้าตั้งค่า → ลงทะเบียน URL ต่อร้านในพอร์ทัล SCB (คู่ Biller ID + ref3
>    prefix เดิม) → ทดสอบ 1 บาท → ผ่านแล้วค่อยถอด `SCB_*` ออกจาก env · partner program ของ SCB ยังไม่มีคำตอบ — ถ้าได้ค่อยตัดการถือ
>    credential ทิ้ง
> 7. เทส `payment-scb-store.test.ts` 11 (เข้ารหัสไม่มี plaintext · คงค่าเดิมเมื่อเว้นว่าง · STAFF/ไม่มีกุญแจ · เลือก credential ·
>    ทดสอบผ่าน/ไม่ผ่าน · ถอด · **token A + intent B ปฏิเสธโดยไม่ถามธนาคาร** · token ปลอม/ร้านระงับ) + unit `secret-box.test.ts` 4 ·
>    `__tests__/setup.ts` ตั้ง default `PAYMENT_CONFIG_KEY`/`SCB_*` ให้เทส (แทน .env.test/CI) · **ตอน deploy**: ตั้ง
>    `PAYMENT_CONFIG_KEY` ใน `.env` บน VPS + ประกาศใน compose แล้ว · ไม่มี backfill
- [x] **ข — SCB Biller ID ของร้าน**: token cache ต่อร้าน, `inquireBillPayment` ใช้ credential ของร้านเจ้าของ intent,
      webhook URL ต่อร้าน `/api/payments/webhook/scb/store/[token]` · **ปุ่ม "ทดสอบการเชื่อมต่อ"** ออก QR
      1 บาทให้เจ้าของจ่ายแล้วรอ callback ≤ 2 นาที — **ผ่านแล้วเท่านั้นถึงเปิดปิดบิลอัตโนมัติ** · ระหว่างนี้ติดต่อ SCB
      เรื่อง partner program (แอปเดียวของเรา ผูกหลาย Biller ID) ถ้าได้จะตัดการถือ credential ของร้านทิ้ง
- [x] `isScbConfigured()` = env ของแพลตฟอร์มเท่านั้น (fallback) · "ร้านนี้พร้อมไหม" ถาม `isStoreScbReady()` · ผู้ดูแลไม่ต้องตั้งโหมดให้ร้านที่ verified แล้ว
- [x] เทส: สลิปซ้ำไม่ปิดบิลซ้ำ · สลิปโอนเข้าบัญชีร้านอื่นถูกปฏิเสธ · ยอดขาดถูกส่งให้พนักงาน (`payment-slip.test.ts`) · webhook ร้าน A ปิดบิล
      ร้าน B ไม่ได้ (`payment-scb-store.test.ts`)

### ✅ Phase 16 — Role-Based Permission เต็มรูปแบบ — ขึ้น production แล้ว 2026-09-16 (PR #8)
> = หัวข้อ "Phase ถัดไป — Role-Based Permission" ข้างบน ปรับให้ `Role` อยู่ใต้ `Store` (ร้านกำหนดบทบาทเอง) ·
> ส่วน F1–F9 ทำไปแล้วใน Phase 13 · **Phase 16 = ขยายให้ครอบ MJD Mobile Order (F11–F22)** ซึ่งก่อนหน้านี้สมาชิกร้านทุกคนเข้าได้หมด
> · **การตัดสินใจ (ล็อกแล้ว 2026-09-16)**:
> 1. resource ใหม่ 5 ตัว: `MO_TABLES` (ผังโต๊ะ/รายละเอียดโต๊ะ/ปิดบิล — ADD เปิด/รวมโต๊ะ · EDIT ปิดบิล/ยืนยันชำระ/กดเสิร์ฟด้วยมือ/พิมพ์
>    ทิกเก็ตซ้ำ · DELETE ยกเลิกโต๊ะ/ยกเลิกรายการ) · `MO_KITCHEN` (VIEW, EDIT = เริ่มทำ/เสร็จ/เสิร์ฟ) · `MO_NOTIFICATIONS` (VIEW, EDIT = รับทราบ)
>    · `MO_MENU` (CRUD + เมนูแนะนำ = EDIT) · `MO_SETUP` (จัดการโต๊ะ + QR Code: ADD สร้างโต๊ะ/ออก QR · EDIT เปลี่ยนชื่อ/พิมพ์ซ้ำ · DELETE
>    ลบโต๊ะ/ยกเลิก QR) · ตั้งค่าร้านยังเป็น OWNER-only ไม่ใช่ resource · หน้าทิกเก็ต `/tickets/[orderId]` เข้าได้ด้วย VIEW ของ
>    `MO_KITCHEN` หรือ `MO_TABLES`
> 2. action ที่กดได้จากสองหน้า (เสิร์ฟ/พิมพ์ทิกเก็ต) ผ่านได้ด้วยสิทธิ์ใดสิทธิ์หนึ่ง — helper `requireStoreAccess(...pairs)` คืน `StoreContext`
>    เดิม จึงแทน `requireStore()` ได้บรรทัดเดียวโดยไม่แก้ตัว action · `PermissionDenied` ย้ายไป `lib/store-errors.ts` ให้
>    `storeErrorMessage()` แปลงได้ · `openTableSession` ฝั่งพนักงาน = `MO_TABLES:ADD` + `requireSellingStore()` (14b) ทั้งคู่
> 3. **preset ที่ 4 "พนักงานเสิร์ฟ"** (`isSystem = false`): MO_TABLES เต็ม · MO_KITCHEN/MO_NOTIFICATIONS VIEW+EDIT · MO_MENU/MO_SETUP VIEW ·
>    ไม่มี F1–F9 เลย · migration backfill สร้างให้ทุกร้านและ**ผูกให้ STAFF ที่ `roleId = null` ทุกคน** — คนกลุ่มนี้เดิมเข้าได้แค่หน้า
>    Mobile Order อยู่แล้ว (F1–F9 ถูกกันด้วย roleId null) สิทธิ์จึงเท่าเดิมพอดี ไม่มีใครหลุดตอน deploy · บทบาทเดิมทุกตัว (ระบบ+ที่ร้านสร้าง)
>    ได้ MO เต็ม ยกเว้น "แคชเชียร์" ได้ระดับพนักงานเสิร์ฟ · เจ้าของปรับลดทีหลังได้ที่ `/roles` (matrix โชว์ MO_* อัตโนมัติ)
> 4. คำเชิญพนักงานใหม่ยังให้ `roleId = null` (เข้าได้เฉพาะ `/settings` ตาม §4) — เจ้าของกำหนดบทบาทที่ `/users`
> 5. **ซ่อนปุ่มรายสิทธิ์แล้ว (2026-09-16 หลัง deploy)** — ทุก client component ของ F1–F9 และ Mobile Order รับ `allowed`/`can*`
>    (ค่าเริ่มต้นเต็ม) จากหน้า (`granted[RESOURCE]` ของ `requirePageAccess`) · หน้าปิดบิลต้อง `MO_TABLES:EDIT` · stock-in/out, ปิดยอด
>    โชว์แบนเนอร์อ่านอย่างเดียวแทนฟอร์ม · POS ปุ่มชำระเงินปิด · เทส `__tests__/components/permission-buttons.test.tsx` · ด่านจริงยังคงเป็น server
> 6. migration แยก 2 ไฟล์: `add_mobile_order_resources` (ALTER TYPE ADD VALUE ×5) → `backfill_mobile_order_permissions` เพราะ PostgreSQL
>    ห้ามใช้ค่า enum ใหม่ในทรานแซคชันเดียวกับที่เพิ่ม · id แถว backfill = md5 (idempotent · ON CONFLICT DO NOTHING) · ซ้อมบนสำเนา
>    production แล้ว diff สะอาด · ไม่มี env ใหม่
> 7. เทส: `permissions.test.ts` +4 (STAFF ไร้บทบาททำอะไร MO ไม่ได้ · พนักงานเสิร์ฟทำได้/ไม่ได้ตาม preset · ครัวเสิร์ฟได้แต่ยกเลิกไม่ได้ ·
>    ทุก preset ครอบ MO_* ครบ) · `onboarding.test.ts` นับบทบาทระบบ 4

### ✅ Phase 17 — พนักงานกดขายอาหารเองได้ (มีโต๊ะ / กลับบ้าน) + รูปภาพที่ร้านอัปโหลดเอง — ขึ้น production แล้ว 2026-09-17 (PR #16)
> **ที่มา**: วันนี้อาหารขายได้ทางเดียวคือลูกค้าสแกน QR สั่งเอง · หน้า `/pos` เดิมขายได้แต่ **สินค้าคลัง** (ตัดสต็อกจริง)
> ไม่ใช่เมนูอาหาร — ร้านที่ลูกค้าสั่งกับพนักงานที่โต๊ะ หรือซื้อกลับบ้านหน้าเคาน์เตอร์ จึงใช้ระบบไม่ได้เลย
> · **การตัดสินใจ (ล็อกแล้ว 2026-09-17)**: จอขายใหม่ขาย **เมนูอาหารอย่างเดียว** (ไม่ยุ่งกับสต็อก) · ออร์เดอร์กลับบ้าน
> **ขึ้น KDS + พิมพ์ทิกเก็ตได้** · รูปภาพ **อัปโหลดเก็บในฐานข้อมูล** · แบบมีโต๊ะ **สั่งก่อน–ปิดบิลทีหลัง** (เส้นทางปิดบิลเดิม)
> · แบ่ง 3 PR ตามลำดับเหมือน Phase 14: 17a รูปภาพ → 17b ขายผ่านโต๊ะ → 17c ขายกลับบ้าน

#### ✅ Phase 17a — อัปโหลดรูปภาพ (F23)
- [x] model `StoreAsset` (ไบต์รูปในฐาน) + migration `add_store_asset` (additive ล้วน ไม่มี backfill)
- [x] `lib/assets.ts` — เพดาน 300KB · `sniffImageType()` อ่าน magic bytes จริง · `assetUrl()`/`parseAssetId()`
- [x] `app/actions/assets.ts` — `uploadStoreAsset` (รับ `File` ตรงจาก Server Action · ด่าน `MO_MENU:ADD/EDIT`)
      และ `deleteStoreAsset` (รูปที่ยังไม่ถูกบันทึก)
- [x] `GET /api/assets/[id]` (public ใน `proxy.ts` · `Cache-Control: immutable`) + `findAssetById()` ใน `lib/store-resolve.ts`
- [x] `components/image-picker.tsx` ใช้ในฟอร์มเมนูและตั้งค่าร้าน (โลโก้/ปก) · ย่อรูปด้วย canvas ก่อนส่ง
- [x] เก็บกวาดรูปเก่าในทรานแซคชันเดียวกับ `saveMenuItem`/`deleteMenuItem`/`updateStoreSettings`
- [x] เทส: `__tests__/unit/assets.test.ts` (7) + `__tests__/integration/assets.test.ts` (7) + เพิ่มใน `tenant-isolation`

#### ✅ Phase 17b — ขายผ่านโต๊ะ (พนักงานสั่งแทนลูกค้า)
- [x] resource ใหม่ `MO_POS` (VIEW/ADD) + migration 2 ไฟล์ (ADD VALUE แยกจาก backfill) ให้บทบาทที่มี `MO_TABLES`
      — ADD ครบได้ VIEW+ADD · ดูอย่างเดียวได้ VIEW · preset ทุกตัวใน `lib/store-provision.ts` ได้ VIEW+ADD
- [x] `lib/order-lines.ts` — ย้ายตัวตรวจ modifier + คิด `unitPrice` ออกจาก `submitOrder` มาใช้ร่วมสองฝั่ง
- [x] `createStaffTableOrder` (`app/actions/staff-order.ts`) — `MO_POS:ADD` + `requireSellingStore()` ·
      หา/เปิด session ของโต๊ะ (คง `assertTableCapacity()`) · กันโต๊ะที่ `AWAITING_BILL` · พิมพ์ทิกเก็ต + SSE หลัง commit
- [x] หน้า `/mobile-order/pos` + `components/menu-pos.tsx` + เมนูใน sidebar (กริดเมนูมีรูป · dialog modifier · ตะกร้า · เลือกโต๊ะ)
      · ปิดบิลใช้เส้นทางเดิม (`/mobile-order/tables/[tableId]/billing`)
- [x] เทส `staff-table-order.test.ts` 9 เคส — เปิดโต๊ะใหม่ · สั่งเพิ่มเข้า session เดิม · โต๊ะรอเช็กบิลสั่งไม่ได้ ·
      ไม่มีสิทธิ์/แพ็กเกจหมดอายุถูกปฏิเสธ · เมนูปิดขาย/ไม่เลือกตัวเลือกบังคับถูกปฏิเสธ · โต๊ะที่ถูกรวมวิ่งเข้าบิลโต๊ะหลัก
- [x] `lib/table-session.ts` (`openOrReuseSession`) — ตรรกะเปิด/หา session เดียวที่ใช้ร่วมกันทั้งลูกค้าสแกน QR,
      ผังโต๊ะ และจอขาย (เดิมฝังอยู่ใน `openTableSession` ที่เดียว)

#### ✅ Phase 17c — ขายกลับบ้าน (ไม่มีโต๊ะ) + KDS รองรับ
- [x] schema: `MobileOrderType` · `MobileOrder.tableSessionId` เป็น optional + `saleId?`/`customerLabel?` ·
      `SaleChannel += TAKEAWAY` · migration **2 ไฟล์** (ALTER TYPE ADD VALUE แยกจากไฟล์ที่ใช้ค่าใหม่)
- [x] `createTakeawaySale` — ทรานแซคชันเดียว: บรรทัดอาหาร → `nextSaleNumber` → `Sale(TAKEAWAY)` + `SaleItem`
      (`menuItemId`, ไม่แตะสต็อก, ไม่มีค่าบริการ) → `MobileOrder(TAKEAWAY)` + รายการรอครัว · retry P2002
- [x] `voidSale` ยกเลิกรายการในครัวของบิลกลับบ้านด้วย (+ SSE ให้ KDS เห็นทันที)
- [x] KDS/ทิกเก็ตรองรับออร์เดอร์ที่ไม่มีโต๊ะ (`listKitchenTickets`, `getKitchenTicket`, `reprintKitchenTicket`)
      → ป้าย "กลับบ้าน #n" แทนเลขโต๊ะ ประกอบที่ `lib/order-label.ts` ที่เดียว (KDS/ทิกเก็ต PDF/เครื่องพิมพ์ครัวเห็นตรงกัน)
- [x] **(2026-10-08 เจ้าของสั่ง) คำเรียกที่นั่ง โต๊ะ/ห้อง** — `placeLabel(kind, code)` / `ticketHeading()` ใน `lib/order-label.ts`:
      ห้องนวด (`Table.kind = ROOM`) ขึ้น "ห้อง 3/1" · โต๊ะปกติ "โต๊ะ A1" — **ตัดสินจากตัวโต๊ะ ไม่ใช่ประเภทร้าน** (ร้านนวดมีทั้งห้องและโต๊ะอาหาร) ·
      ครอบ KDS · ทิกเก็ต PDF · เครื่องพิมพ์ครัว (payload เปลี่ยนเป็น `heading` — แก้บั๊กเดิมที่พิมพ์ "โต๊ะ กลับบ้าน #3" ด้วย) · หน้าปิดบิล/ใบแจ้งยอด/หมายเหตุบิล ·
      รายละเอียดโต๊ะ · แจ้งเตือน · QR · หัวหน้าลูกค้า · ข้อความ error ของการเปิด/ยกเลิก/ลบ · query ที่ป้อนหน้าเหล่านี้พก `tableKind` ·
      ข้อความเรื่อง "รวมโต๊ะ" คงคำว่าโต๊ะ (ห้องรวมไม่ได้) · เทส `order-label.test.ts` + KDS ห้อง · ไม่มี migration/env
      - [ ] deploy + เจ้าของลองหน้าจริง
- [x] เทส `takeaway-sale.test.ts` 11 เคส — บิล+ออร์เดอร์ครบในทรานแซคชันเดียว · **ยิงพร้อมกัน 8 บิลได้เลขไม่ซ้ำ** ·
      ไม่ตัดสต็อก · เงินสดไม่พอไม่ผ่าน · โผล่ใน `/pos/history`+ปิดยอด+รายงาน · void แล้วครัวถูกยกเลิก ·
      เมนูของร้านอื่นขายไม่ได้
- [x] UI: สวิตช์โหมด "ขายเข้าโต๊ะ / กลับบ้าน" ในจอขาย + ช่องชื่อลูกค้า + dialog ชำระเงิน (CASH/TRANSFER/QR)
      + ใบเสร็จพิมพ์ได้ (ใช้ `components/receipt.tsx` เดิม — `sku`/`unit` กลายเป็น optional เพราะเมนูอาหารไม่มี)
- [x] `Sale.channel = TAKEAWAY` โผล่เป็นป้าย "อาหารกลับบ้าน" ใน `/pos/history`


### 🔧 Phase 20 — ตัวเลือกร้านนวด / สปา (F27–F29) — 20a+20b ขึ้น production แล้ว 2026-09-23 (PR #26) · 20c ขึ้น production แล้ว 2026-09-24 พร้อม 20e (PR #32)
> **ที่มา (เจ้าของสั่ง 2026-09-22)**: (1) ประวัติพนักงานนวด (2) เมนู → โปรแกรมนวดแยกตามราคา (3) พนักงานนวดผูกกับรายการ (4) โต๊ะ → ห้องนวด
> (5) จัดการว่าง/ไม่ว่าง ช่วงวันเวลา รายการนวด/นาที ห้อง และจองล่วงหน้าได้ (6) รู้ว่าใครว่าง/ไม่ว่าง
> · **การตัดสินใจ**: "ใช้ร่วมกันได้กรณีร้านนวด" → สวิตช์ `spaEnabled` เปิดเพิ่มจากของเดิม ไม่ใช่โหมดสลับ · `MenuItem.itemType FOOD/SERVICE` · `Table.kind TABLE/ROOM` ·
> ประเภทครัว (Phase 19) = ประเภทบริการ ผูกทั้งโปรแกรม/ห้อง/ทักษะ · พนักงานนวดไม่ล็อกอิน · ลูกค้ายังไม่จองเอง · ค่ามือค่อยทำ (20c) · ห้องละ 1 คน ·
> POS/สต็อกยังใช้ตามเดิม · ปิดบิล/รายงาน/ปิดรอบ ใช้เส้นทางเดิมทั้งหมด (เก็บแค่ `SaleItem.therapistId`)

#### 20a — สวิตช์ + พนักงานนวด + โปรแกรม/ห้องมีชนิด + ขายบริการ ✅ (ขึ้น production แล้ว 2026-09-23)
- [x] schema: `Therapist` (+ m:n `_TherapistSkills`) · `MenuItem.itemType/durationMinutes` · `Table.kind/stationId` · `MobileOrderItem.therapistId` · `SaleItem.therapistId` ·
      `StoreSettings.spaEnabled` · `ResourceKey` +`SPA_THERAPISTS`,`SPA_BOOKINGS` — migration 3 ไฟล์ (ADD VALUE แยก · additive · backfill สิทธิ์) · ซ้อมบน dev+test แล้ว diff สะอาด
- [x] F27 ทั้งหมด (ดู §5) · เทส 623/623
- [x] เอกสาร §2/§5/§8 · CLAUDE.md กติกาข้อ 5 (FK ใหม่: therapistId/skillIds/stationId ของห้อง) + สถานะ
- [x] **deploy 2026-09-23 (ขึ้นพร้อม 20b ใน PR #26)** — ไม่มี env ใหม่ · ตรวจในฐานจริงแล้ว: `therapist` มีตาราง · `role_permission` มี `SPA_THERAPISTS`/`SPA_BOOKINGS` ครบ 12/12 บทบาท
      · ทุกร้าน `spaEnabled = false` ตามค่าเริ่มต้น (ร้านอาหารเดิมไม่เห็นความเปลี่ยนแปลง) — เหลือเปิดสวิตช์ในร้านทดลองแล้วลองใช้จริง

#### 20b — กะ + จองล่วงหน้า + กระดานว่าง/ไม่ว่าง (F28) ✅ (ขึ้น production แล้ว 2026-09-23)
- [x] `TherapistShift` (รายวัน + คัดลอกทั้งสัปดาห์ · unique therapistId+workDate) · `Booking` + enum `BookingStatus` · `StoreSettings.bookingBufferMinutes` (default 10)
      — migration `20260923090000_add_therapist_shift_and_booking` **additive ล้วน ไฟล์เดียว** (สร้าง TYPE ใหม่ทำในทรานแซคชันเดียวกับที่ใช้ได้ ข้อห้ามมีเฉพาะ `ALTER TYPE … ADD VALUE`)
      · `migrate diff` = No difference detected · `TherapistShift`/`Booking` อยู่ใน `STORE_SCOPED_MODELS`
- [x] **กันจองซ้อนแบบ concurrent** — `lib/booking.ts`: `pg_advisory_xact_lock(720_003, hashtext(therapistId))` แล้ว `(720_004, hashtext(tableId))` **ลำดับคงที่** ·
      `resolveBookingTarget()` ตรวจโปรแกรม/ทักษะ/ประเภทห้อง · `assertWithinShift()` (ไม่มีแถวกะ = จองได้ → **20e เปลี่ยนเป็นจองไม่ได้**) · เทส 10 คำขอพร้อมกันผ่าน 1 · เช็กอินพร้อมกัน 5 ได้ออร์เดอร์ใบเดียว
- [x] `/spa/bookings` ตารางรายวัน `?date=` + ฟอร์ม (กรองทักษะ · ป้าย "คิวชน/นอกกะ" · ห้องไม่บังคับ) · `/spa/shifts` ตารางกะรายสัปดาห์ `?week=` ·
      เช็กอินผ่าน `requireSellingStore()` + `openOrReuseSession` + `buildOrderLines` → ปิดบิลหน้าเดิม · เตือนคิวใกล้ถึง 15 นาทีในหน้าแจ้งเตือน + badge
- [x] `/spa/board` กระดานสด (พนักงาน 6 สถานะ — 20h เพิ่ม "รอเริ่มนวด" + เลือกวัน + การ์ดห้อง · คำนวณสดล้วน) · SSE topic `bookings` + polling สำรอง · สถานะจองเดินตามงานจริง (เริ่มนวด/เสร็จ/ปิดบิล)
- [x] resource `SPA_BOOKINGS` (มาจาก 20a ไม่มี migration สิทธิ์ใหม่) · tenant-isolation +6 query +6 action · เทสใหม่ 16 (651 ทั้งชุด) · เอกสาร §2/§5 F28/§6a/§8
- [x] **deploy 2026-09-23 (PR #26 · CI run 35819853906)** — backup `posmobileorderdb-20260923-114231.dump` → ซ้อม `migrate deploy` บนสำเนา production ในเครื่อง
      (25 → 29 migration · `migrate diff` = No difference detected) → merge → CI เขียวครบ 3 job · สลับ blue → **green**
      · ตรวจในฐานจริง: `_prisma_migrations` = 29 · `booking`/`therapist_shift` มีตาราง (0 แถว) · `store_settings.bookingBufferMinutes` = 10 ทุกร้าน
      · ยืนยันโค้ดใหม่ในคอนเทนเนอร์ที่รับ traffic: `ls .next/server/app/(staff)/(app)/spa` → board/bookings/shifts/therapists
      > ⚠️ **กับดักใหม่**: Prisma 7 ไม่มี `migrate diff --from-url` แล้ว ใส่ไปได้หน้า help + **exit 0 เหมือนผ่าน** — ต้องใช้ `--from-config-datasource`
      > โดยตั้ง `DATABASE_URL` ของฐานที่จะตรวจเป็น env นำหน้าคำสั่ง (`prisma7.config.ts` โหลด dotenv ซึ่งไม่ override env เดิม)

#### 20c — รายงานต่อพนักงานนวด (F29) — ✅ ขึ้น production แล้ว 2026-09-24 (รวมเข้า PR #32 ของ 20e · PR #28 เดิมถูก merge เข้า branch นั้น)
- [x] ยอด/จำนวนครั้ง/นาทีรวม ต่อคน ต่อช่วงวัน จาก `SaleItem.therapistId` (+ `MenuItem.durationMinutes`) · หน้าประวัติรายคน · ไม่มี query ข้ามร้านใหม่
- [x] `/spa/reports` + `/spa/therapists/[therapistId]` + `components/day-range-picker.tsx` · เมนู "รายงานพนักงานนวด" ใน sidebar · **ไม่มี migration ไม่มี env ใหม่**
- [x] deploy: ขึ้นพร้อม 20e — PR #32 · CI run 35960037250 · 2026-09-24 (commit `7f7463b` อยู่ในสาย merge ของ #32)

#### 20d — ปรับหน้าจอร้านสปาหลังเจ้าของทดลองใช้ (เจ้าของสั่ง 2026-09-23 · 7 ข้อ)
- [x] (1)(4)(6) ร้านที่เปิด `spaEnabled` เห็นชื่อหน้า/เมนู "จัดการเมนูอาหาร/ร้านสปา" · "ขายอาหาร/ร้านสปา" · "ผังโต๊ะอาหาร/ห้องสปา"
      (`NavItem.spaLabel` ใน sidebar · `lib/spa-title.ts` ชื่อแท็บเบราว์เซอร์) · ร้านอาหารล้วนเห็นชื่อเดิม
- [x] (2)(5)(6) แท็บแยก อาหาร / นวดสปา (หน้าจัดการเมนู + จอขาย) และ โต๊ะอาหาร / ห้องสปา (ผังโต๊ะ) — `components/segment-tabs.tsx` ตัวเดียว
      · จอขายใช้ตะกร้าร่วมกันทุกแท็บ (บิลเดียวมีทั้งอาหารและนวดได้) · เพิ่มรายการจากแท็บไหนได้ชนิดของแท็บนั้นเป็นค่าเริ่มต้น
- [x] (3) "จอง 17:31 ไม่ได้" ไม่ใช่เรื่องเศษนาที — เป็น**พักระหว่างคิว 10 นาที** (`bookingBufferMinutes`) ที่ไม่เคยมีที่ให้ตั้งและข้อความไม่บอก
      → ช่อง "พักระหว่างคิวนวด (นาที)" 0–120 ในตั้งค่าร้าน (โผล่เมื่อเปิดสปา · ไม่ส่งมา = ไม่แตะค่าเดิม) · `clashMessage()` ใน `lib/booking.ts`
      บอกเวลาเริ่มได้เร็วสุด/ต้องจบก่อน พร้อมจำนวนนาทีพัก · hint ใต้ช่องเวลาในฟอร์มจอง
- [x] (7) **1 ลูกค้า = 1 บิล ในห้องสปา** — ห้องเดียวเปิดได้หลาย session พร้อมกัน (**1 บิล = 1 session ยังเป็นกติกาเดิม** รายงาน/ปิดรอบ/QR ไม่ต้องแก้)
      · migration `20260923150000_add_table_session_customer_label` (คอลัมน์ nullable ล้วน)
      · `openOrReuseSession` รับ `sessionId` (เข้าบิลที่เลือก — ต้องเป็นบิลเปิดของห้องนี้) / `newCustomer` (เปิดบิลใหม่แยก เฉพาะ ROOM)
      · เช็กอินคิวจอง: ลูกค้าคนเดิม (ชื่อตรง + เบอร์ตรงถ้ามีทั้งคู่ · `findCustomerSession`) เข้าบิลเดิม · คนอื่น = บิลใหม่ป้ายชื่อลูกค้า
      · จอขาย: ห้องที่มีบิลอยู่**ต้องเลือก** "เพิ่มในบิลของ…" หรือ "ลูกค้าใหม่ (เปิดบิลแยก)" + ชื่อ — server ปฏิเสธถ้าไม่เลือก
      · ปิดบิล/ยกเลิก: คืนห้องเป็นว่างเฉพาะเมื่อไม่มีบิลเปิดเหลือ (`releaseTableIfIdle` + `SELECT … FOR UPDATE` แถวห้อง กันปิดพร้อมกันแล้วห้องค้าง)
      · QR ชั่วคราวถูกตัดเมื่อห้องว่างจริงเท่านั้น · รวมโต๊ะไม่ได้เมื่อห้องมีหลายบิล
      · ผังห้องแสดงบิลแยกต่อลูกค้าพร้อมปุ่มปิดบิลรายใบ · หน้าออร์เดอร์/ปิดบิลรับ `?session=` + ตัวสลับบิล (`components/bill-switcher.tsx`)
      · ⚠️ ข้อจำกัดที่ยอมรับ: ลูกค้าสแกน QR ของห้องที่มีหลายบิล = เข้าบิลล่าสุด (ลูกค้าสปาแทบไม่สแกนเอง)
      · เทส `spa-split-bill.test.ts` 9 (รวมปิดสองบิลพร้อมกัน · ปิดบิลสุดท้ายพร้อมเปิดบิลใหม่) · tenant-isolation +2

#### 20e — ปรับร้านสปารอบ 2 + แยกรายงานอาหาร/นวด (เจ้าของสั่ง 2026-09-24 · ข้อ 2–8) — ✅ ขึ้น production แล้ว 2026-09-24 (PR #32)
> PR เดียวรวม 20c (#28) + 20d ข้อ 7 (#31) + ของใหม่ · **มี migration 2 ไฟล์ที่ยังไม่ขึ้น production**
> (`20260923150000_add_table_session_customer_label` จาก #31 และ `20260924090000_add_sale_item_kind`) → ต้อง backup + ซ้อมบนสำเนาก่อน merge
- [x] (2) **ไม่มีกะ = จองไม่ได้** — `assertWithinShift()` ปฏิเสธเมื่อไม่มีแถวกะ + ตรวจซ้ำตอน `checkInBooking` (กะถูกลบหลังจอง = เช็กอินไม่ผ่าน ถอยทั้งทรานแซคชัน)
      · ฟอร์มจองปิดตัวเลือกพนักงานที่ไม่มีกะ/หยุด · แถวบนไทม์ไลน์จาง + "ยังไม่ลงกะ · จองไม่ได้" · กดช่องว่าง = toast พร้อมปุ่มไปตารางกะ
      · **ไม่แตะ** จอขาย/มอบหมายพนักงาน walk-in (ไม่ต้องมีกะ) · คิวเก่าที่จองไว้ก่อนเปลี่ยนกติกาไม่ถูกยกเลิกเอง แต่จะเช็กอินไม่ผ่านจนกว่าจะลงกะ
- [x] (3) แท่งคิวบนตารางจองสีตามสถานะ (จองไว้/เช็กอิน/กำลังนวด/เสร็จ — ใช้ token เดียวกับ chip · `.booking-bar` ใน globals.css) + คำอธิบายสี · คิวที่เสร็จยังโชว์แบบจาง
- [x] (4) แถบเวลามีขีดเต็มชั่วโมง (ตัวเลข) + ขีดครึ่งชั่วโมง (เส้นประ ":30") ลากลงทุกแถว · เส้น "ตอนนี้" สีแดง (นาทีคำนวณฝั่ง server) · ช่องจองละเอียดครึ่งชั่วโมง
- [x] (5) **ห้องรอเริ่มนวด** — `listServicesAwaitingStart()` (บรรทัด SERVICE `AWAITING_KITCHEN` ในบิลเปิด · คำนวณสด ไม่มีปุ่มรับทราบ · walk-in ก็ขึ้น)
      · แถบบนผังโต๊ะ (กดแล้วสลับแท็บห้อง + เลื่อนไปการ์ด) · การ์ดห้องมีกรอบเตือน + ปุ่ม **เริ่มนวด** (ใช้ `startServiceItem` เดิม · ยังไม่มอบหมาย = ปุ่มไปหน้าห้อง)
      · การ์ด "ห้องรอเริ่มนวด" ในหน้าแจ้งเตือน + นับใน badge (`getPendingNotificationCount`)
- [x] (6) ที่เจ้าของเจอบนเว็บจริง = #31 ยังไม่ deploy · ปิดช่องที่เหลือ: `/billing` ของห้องหลายบิลที่ไม่มี `?session=` ต้องเลือกลูกค้าก่อน (ไม่เดาบิลล่าสุด) ·
      ลูกค้าสแกน QR ห้องที่มีหลายบิล **จ่ายเองไม่ได้** (`sharedRoom` · `/pay` บอกให้จ่ายกับพนักงาน · `startCustomerPayment`/`submitPaymentSlip` ปฏิเสธซ้ำด้วย `hasMultipleOpenBills()`)
- [x] (7) รายงานสปา: ตาราง **พนักงาน × วัน** (ยอด/ครั้ง + รวมแถว/คอลัมน์) + **พนักงาน × โปรแกรม** (`getTherapistDailyMatrix`) · การ์ดยอดนวดทั้งร้านแยก "ไม่ระบุพนักงาน"
- [x] (8) **แยกรายงานอาหาร / นวดสปา / สินค้าหน้าร้าน** — `SaleItem.kind` (enum `SaleLineKind` snapshot · migration เติมค่าบิลเก่า: productId → PRODUCT ·
      มีพนักงานนวดหรือเมนู SERVICE → SERVICE · ที่เหลือ FOOD · แล้วตั้ง NOT NULL ไม่มี default)
      · `/reports` เลือกช่วงวัน (`?from=&to=` · เพดาน 366 วัน `MAX_REPORT_DAYS`) · การ์ด 3 ประเภท + แถว "ค่าบริการ − ส่วนลด" (ท้ายบิล ไม่กระจายเข้าประเภท — เจ้าของเลือก)
        → บวกกันเท่ายอดสุทธิพอดี (มีเทส) · กราฟแท่งซ้อนรายวัน (`components/sales-kind-chart.tsx` · สี `--chart-1..3` ผ่าน validator) + ตารางตัวเลข · ขายดีแยกประเภท · สัดส่วนวิธีชำระตามช่วงเดียวกัน
      · **CSV** `GET /api/reports/sales-csv?from=&to=&kind=` (`lib/sales-csv.ts` · BOM ให้ Excel อ่านไทย · กันสูตร Excel · สิทธิ์ `REPORTS:VIEW` / ไฟล์นวดรับ `SPA_THERAPISTS:VIEW` ด้วย · `no-store`)
      · ปิดรอบ (`/pos/closing`) และรายงานแบรนด์ **ยังไม่แยก** ในรอบนี้ (เจ้าของเลือกเฉพาะหน้ารายงาน + รายงานสปา)
- [x] เทส: `booking.test.ts` +2 (ไม่มีกะ · กะถูกลบก่อนเช็กอิน · รอเริ่มนวดขึ้น/หาย) · `spa-split-bill.test.ts` +1 · `sales-by-kind.test.ts` 5 · `day.test.ts` +1 ·
      tenant-isolation +7 query · helper `createFullDayShifts()` (เทสที่จองคิวต้องปูกะก่อน) · **704 ทั้งชุดผ่าน** · `pnpm build` ผ่าน
- [x] **deploy 2026-09-24 (PR #32 · CI run 35960037250)**: backup `posmobileorderdb-20260924-121414.dump` (อยู่ใน `D:\MJD_Backup`) → ซ้อมบนสำเนา: ขึ้น 2 migration → 31 ·
      `migrate diff` สะอาด · `sale_item` 29 แถว = FOOD ทั้งหมด ไม่มี NULL · บิล COMPLETED 20 ใบ ฿6,815.00 = รายการ + ค่าบริการ − ส่วนลด (diff 0) → merge → สลับ green → blue ·
      ตรวจฐานจริง: `_prisma_migrations` = 31 · `kind` FOOD 29 · `ls .next/server/app/api/reports` ในคอนเทนเนอร์ blue = `sales-csv` · PR #28/#31 ปิด (รวมเข้า #32)
- [x] เจ้าของทดสอบหน้าจริงแล้ว → เจอเรื่องต่อ 3 ข้อ ทำเป็น 20f

#### 20f — QR ตอนปิดบิล + ตัวกรองรายงานสปา + hover ตารางจอง (เจ้าของสั่ง 2026-09-24 รอบ 2) — ✅ ขึ้น production แล้ว 2026-09-24 (PR #33)
> ไม่มี migration ไม่มี env ใหม่
- [x] (1) **ปิดบิลด้วยพร้อมเพย์ต้องแสดง QR ก่อนเสมอ** — เดิม (ตั้งแต่ Phase 10) หน้าปิดบิลพนักงานเลือกพร้อมเพย์แล้วกดยืนยัน = ปิดบิลทันทีไม่มี QR
      · `prepareStaffPromptPay` (`MO_TABLES:EDIT` · **ยอดคิดที่ server จากบิล** · ไม่ปิดบิล) ตามโหมดร้าน: SCB ที่ต่อได้ = QR ธนาคารพก ref1 ผ่าน `issuePaymentIntent` เดิม (กดซ้ำได้ใบเดิม · ธนาคารล่ม = ถอยไป QR ร้าน)
        → บิลปิดเองเมื่อ callback มา (หน้าจอฟัง SSE + โพลสำรอง 3 วิ ผ่าน `getStaffBillStatus` ที่อ่านอย่างเดียว **ไม่ยิงถามธนาคาร**) · ร้านอื่น = QR พร้อมเพย์ของร้าน + ปุ่ม "ได้รับเงินแล้ว — ปิดบิล"
      · ปุ่มปิดบิลแบบพร้อมเพย์กดได้เมื่อแสดง QR ของยอดปัจจุบันแล้วเท่านั้น (ยอดเปลี่ยน = เตือนสร้างใหม่) · โหมด SCB ยังมีปุ่มปิดเองสำรองกรณี callback ไม่มา
- [x] (2) `/spa/reports` แถบตัวกรอง (`components/spa-report-filter.tsx`): ช่วงวัน · พนักงานนวด · ประเภทบริการ — URL `?from=&to=&therapist=&type=` ·
      `SpaReportFilter` ใน `getTherapistSalesReport`/`getTherapistDailyMatrix`/`listSalesForExport` (`spaFilterSql()`) · CSV พาตัวกรองไปด้วย ·
      ⚠️ ประเภทบริการอ่านจาก `MenuItem.stationId` ปัจจุบัน (ไม่ snapshot) — ย้ายประเภทโปรแกรมทีหลัง รายงานย้อนหลังย้ายตาม
- [x] (3) ตารางจอง hover: แท่งคิว = ลูกค้า · โปรแกรม · **เริ่ม–สิ้นสุด** · พนักงาน/ห้อง · สถานะ · ช่องว่าง = "จองได้ HH:MM · ว่างถึง HH:MM" (คิวถัดไป − พัก หรือหมดกะ) / ไม่ว่าง / นอกกะ
- [x] เทส: `staff-promptpay.test.ts` 5 · `sales-by-kind.test.ts` +1 (ตัวกรอง + id ร้านอื่นได้ผลว่าง) · tenant-isolation +2 action · **712 ทั้งชุดผ่าน** · `pnpm build` ผ่าน
- [x] **deploy 2026-09-24 (PR #33 · CI run 35970803906)** — ไม่มี migration · สลับ blue → green
- [x] (4) รายงานทุกหน้า (`/reports` · `/spa/reports` · ประวัติรายคน · CSV) **เปิดมาที่วันนี้วันเดียว** แล้วผู้ใช้เลือกช่วงเอง (เจ้าของสั่ง 2026-09-24) — `resolveDayRange` ค่าเริ่มต้น `days = 1` · ปุ่ม "30 วันล่าสุด" → "วันนี้"

#### ✅ 20g — ปิดยอดแยกตามช่องทางชำระเงิน (เจ้าของสั่ง 2026-09-24) — ขึ้น production แล้ว 2026-09-24 (PR #36 · CI run 35981268505)
> ที่มา: "การปิดยอดเงินควรแยกประเภทการจ่าย เผื่อจ่ายจากหลายช่องทาง จะได้เช็คเงินได้" · ตัดสินใจ: แยกยอดตามช่องทาง (1 บิลยังจ่ายทางเดียว) ·
> สรุปทั้งร้านรายวันรวมบิลที่ธนาคารปิดเอง · ช่องทางอื่นกรอกยอดจริงได้แต่ไม่บังคับ · **มี migration 1 ไฟล์**
- [x] migration `20260924150000_split_closing_payment_methods`: `CashierClosing.totalPromptPay` (แยกจาก `totalCard`) + `counted{Transfer,QR,PromptPay,Card}` nullable ·
      เติมค่ารอบเก่า = คำนวณพร้อมเพย์ใหม่จากบิลจริงของแคชเชียร์/วัน (เวลาไทย) แล้วหักจาก `totalCard` เดิม → ผลรวมไม่เปลี่ยน
      · ซ้อมบนสำเนา production (dump 20260924-121414): ขึ้น 3 migration · diff สะอาด · production ยังไม่มีรอบปิด (0 แถว) → ทดสอบ SQL เติมค่าด้วยแถวสมมติ 6 แถว ผลรวมตรง
- [x] `lib/closing-channels.ts` — ลำดับ/ชื่อช่องทาง + `bucketByChannel()` **ที่เดียว**ที่ตัดสินว่าวิธีชำระลงถังไหน (หน้าจอ · `closeCashierDay` · สรุปทั้งร้าน ใช้ร่วม)
- [x] ฟอร์มปิดรอบเป็นตาราง 5 ช่องทาง: ยอดในระบบ · ยอดจริงที่ตรวจได้ · ส่วนต่างสด (เงินสดบังคับ · ช่องอื่นว่าง = "ไม่ได้ตรวจ" ไม่ใช่ 0)
      · ผลการปิดรอบ/ประวัติแสดงส่วนต่างรายช่องทาง (`ClosingChannelLine`)
- [x] `getStoreDaySummary()` — สรุปทั้งร้านรายวันแยกช่องทาง × คนปิดบิล รวมแถว "ระบบ (ธนาคารปิดบิลให้เอง)" + สถานะปิดรอบของแต่ละคน ·
      ท้ายหน้า `/pos/closing` เห็นเฉพาะ `REPORTS:VIEW` · อ่านอย่างเดียว ไม่มีปิดยอดรวม
- [x] เทส `closing.test.ts` +3 · `payment.test.ts` ปรับ · tenant-isolation +1 query · **717 ทั้งชุดผ่าน** · `pnpm build` ผ่าน
- [x] deploy 2026-09-24: backup `posmobileorderdb-20260924-162525.dump` → merge → CI → `_prisma_migrations` = 32 · `\d cashier_closing` มี `totalPromptPay` + `counted*` ครบ · สลับไป green
- [ ] เจ้าของลองปิดรอบจริง

#### 20h — กระดานห้องตรงกับตารางจอง + ปุ่มสถานะ + ทิกเก็ตจัดห้อง (เจ้าของสั่ง 2026-10-08)
- [x] `getSpaBoard` เขียนใหม่ให้คิดจากสถานะคิว (แหล่งเดียวกับ `/spa/bookings`) + `?date=` เลือกวัน · ลิงก์ไป-กลับระหว่างสองหน้าพาวันที่ไปด้วย
- [x] ปุ่มเช็กอิน / เริ่มนวด / เสร็จแล้ว / พิมพ์ทิกเก็ต บนตารางจอง (ซ่อนตามสิทธิ์) · ไม่มี migration ไม่มี env
- [x] `/tickets/booking/[bookingId]` ทิกเก็ตจัดห้อง (`?auto=1` เด้งกล่องพิมพ์) · สิทธิ์ `SPA_BOOKINGS`
- [x] **ปุ่มปิดคิวตามสถานะ** (เจ้าของสั่ง 2026-10-08): "ไม่มาตามนัด" เฉพาะคิวที่ยังไม่เช็กอิน · "ยกเลิกคิว" ได้จนกว่าจะเริ่มนวด · เริ่มนวดแล้วไม่มีทั้งสองปุ่ม ·
      ด่านเดียวกันที่ server (`closeBooking`) · ยกเลิกคิวที่เช็กอินแล้ว = ยกเลิกรายการนวดในบิลห้องในทรานแซคชันเดียวกัน (เดิมบิลยังคิดเงินโปรแกรมที่ไม่ได้นวด)
- [x] **เริ่มนวด/เสร็จแล้วไม่ติดค้าง** (เจ้าของเจอคิวปิดไม่ได้ 2026-10-08): หารายการในบิลจากบิล + โปรแกรม ไม่บังคับพนักงานตรง (เปลี่ยนพนักงานหลังเช็กอินได้) ·
      "เสร็จแล้ว" กดได้ตั้งแต่เช็กอิน · รายการในบิลไปถึงสถานะปลายทางแล้ว (เริ่ม/เสร็จจากหน้าห้อง) = คิวตามให้ทันโดยไม่ error · รายการถูกยกเลิก = ปฏิเสธ
- [x] **ปิดบิล/ชำระเงินจากตารางจอง** (เจ้าของสั่ง 2026-10-08): ปุ่ม "ปิดบิล / ชำระเงิน" บนคิวที่บิลห้องยังเปิด (`BookingRow.billOpen` · สิทธิ์ `MO_TABLES:EDIT`)
      เปิดหน้าปิดบิลเดิมของลูกค้าคนนั้น (`?session=&back=bookings`) — ทุกวิธีชำระ/QR/เงินทอนเส้นทางเดิม · จ่ายเสร็จกลับมาตารางจอง
- [x] **คิวค้างเกินเวลาปิด/ยกเลิกได้** (เจ้าของสั่ง 2026-10-08): "ยกเลิกคิว" ได้ทุกคิวที่ยังไม่จบ — บิลยังเปิดและรายการกำลังนวด = ปฏิเสธ (ให้กดเสร็จ) ·
      บิลปิด/ยกเลิกแล้ว = ปิดคิวได้ทั้ง "เสร็จแล้ว"/"ยกเลิกคิว" · **ยกเลิกบิลห้อง (`cancelTableSession`) ยกเลิกคิวที่เช็กอิน/กำลังนวดของบิลนั้นด้วย** (เดิมค้างตลอดไป) ·
      ปุ่มไม่มาตามนัด/ยกเลิกคิวอยู่ในแถวรายการด้วย (ถามยืนยันก่อน)
- [x] **กระดานห้องนวดแบบการ์ด** (เจ้าของสั่ง 2026-10-08 "อันเดิมดูธรรมดา มองภาพยาก") — `components/spa-board.tsx`:
      การ์ดต่อห้อง/พนักงาน (สลับมุมมองได้ จำต่อเครื่อง) · แถบสีซ้าย + chip ตามสถานะ · ส่วน "ตอนนี้" ลูกค้า/โปรแกรม/พนักงาน + **แถบความคืบหน้าเดินเองทุก 30 วิ** (เหลือ/เกินกี่นาที) ·
      ห้องว่างบอกว่างถึงกี่โมง · คิวถัดไป 3 คิว + "อีก n คิว" · ปุ่มบนการ์ด (เช็กอิน · เริ่มนวด · เสร็จแล้ว · ปิดบิล `?back=board` · ทิกเก็ต) ·
      chip สรุปกดกรองสถานะ · ไทม์ไลน์ย่อทั้งวันพร้อมเส้นตอนนี้ · `getSpaBoard` เพิ่ม `current` / `billSessionId`
- [x] **สีสถานะแยกกันชัด** (เจ้าของสั่ง 2026-10-08): token `--q-*` 7 โทน (จองไว้ น้ำเงิน · เช็กอิน ม่วง · กำลังนวด ส้ม · รอลูกค้า เหลืองเข้ม · รอปิดบิล ชมพู · ว่าง เขียว · เสร็จ เทา · เกินเวลา แดง) ·
      ชื่อ/คลาสอยู่ที่ `lib/booking-status.ts` ใช้ร่วมตารางจอง + กระดาน (เดิมเช็กอิน teal กับเสร็จเขียวใกล้กัน) · เทส `spa-board.test.tsx` 5
- [x] **รวมเป็นหน้าเดียว "คิวนวด"** (เจ้าของสั่ง 2026-10-08 "กระชับ ไม่เปลืองหน้า"): `/spa/bookings?tab=now|timeline|list` · หัวหน้าใช้ร่วม (เลือกวัน · จองคิว) ·
      ไม่ระบุแท็บ วันนี้เปิด "ตอนนี้" วันอื่นเปิด "ตารางเวลา" · **ตอนนี้** = การ์ดเดิม (ไม่มีไทม์ไลน์ย่อ · การ์ดที่ไม่มีคิวไม่มีส่วนคิวถัดไป) ·
      **ตารางเวลา** = ไทม์ไลน์เดิม + สลับแถวตามพนักงาน/ตามห้อง (ตามห้อง: กดช่องว่างจองโดยเลือกห้องไว้ให้) ·
      **รายการ** = 4 คอลัมน์ ปุ่มขั้นถัดไปปุ่มเดียว (เช็กอิน → เริ่มนวด → เสร็จแล้ว → ปิดบิล) ที่เหลือในเมนู "⋯" ·
      `/spa/board` redirect ไปแท็บตอนนี้ · เมนูเดียว "คิวนวด" + badge `countSpaQueueActions()` (ใกล้ถึง/เลยเวลายังไม่เช็กอิน · รอเริ่มนวด · นวดเกินเวลา · นวดเสร็จบิลยังเปิด) ·
      **หน้าแจ้งเตือนเลิกแสดง/นับคิวจอง** (เหลือห้อง walk-in รอเริ่มนวด) · เทส `spa-queue.test.tsx` 4 · tenant-isolation +1 query
- [x] ตารางเวลาของวันนี้เลื่อนไปที่เวลาปัจจุบันเองตอนเปิดแท็บ (ครั้งเดียว ไม่ดึงกลับตอน refresh) · คอลัมน์ชื่อพนักงาน/ห้องอยู่กับที่ (`.timeline-label` sticky) ·
      ภาพคู่มือหน้าคิวนวด 3 ภาพถ่ายใหม่จากระบบจริง (`spa-board` · `spa-bookings` · `spa-queue-list`)
- [x] **ปุ่มสถานะทีละขั้นเท่านั้น** (เจ้าของสั่ง 2026-10-08 — กดจ่ายก่อนเริ่มนวดแล้วห้องปิด): เช็กอิน → เริ่มนวด → เสร็จแล้ว → ปิดบิล ·
      "เสร็จแล้ว" เฉพาะกำลังนวด · "ปิดบิล / ชำระเงิน" เฉพาะนวดเสร็จ/บิลรอปิด (การ์ด · แถวรายการ · กล่องรายละเอียด · เมนู ⋯ ไม่มีทางลัด) ·
      server ยังยอมให้ "เสร็จแล้ว" จากเช็กอินไว้สำหรับกู้คิวค้าง (#78) แต่ไม่มีปุ่มใน UI
- [x] **เตือนบนหน้าปิดบิลเมื่อยังนวดไม่เสร็จ** (เจ้าของสั่ง 2026-10-08): `BillingView.unfinishedServices` (บรรทัด SERVICE ที่ยังไม่ SERVED) → แถบเตือนบอกรายการ/พนักงาน/สถานะ ·
      ถามยืนยันก่อนกดรับเงินและก่อนออก QR ธนาคาร (ธนาคารปิดบิลเองทันทีที่ลูกค้าจ่าย) · หน้าปิดบิลเปิดจากผังห้องได้โดยไม่ผ่านปุ่มทีละขั้น จึงต้องเตือนที่นี่
- [x] **แท็บรายการเรียงตามเวลาทำรายการ ล่าสุดก่อน + เวลาทำรายการ** (เจ้าของสั่ง 2026-10-08): `BookingRow.createdAt/checkedInAt` · แต่ละแถวขึ้น "จองเมื่อ … · เช็กอิน …" (เวลาไทย) ·
      ไทม์ไลน์/การ์ดยังเรียงตามเวลานัด
- [x] **ผังโต๊ะของร้านสปาเหลือแค่โต๊ะอาหาร** (เจ้าของสั่ง 2026-10-08): เอาแท็บ "ห้องสปา" ออก ชื่อเมนู/หน้า "ผังโต๊ะอาหาร" · มีลิงก์ไปหน้าคิวนวดแทน (ห้องจัดการที่นั่นที่เดียว)
- [x] **ห้องขึ้น "ห้อง" ในประวัติการขาย/ใบเสร็จ** (เจ้าของสั่ง 2026-10-08): `SaleListItem.tableKind` · หมายเหตุบิลเก่า "โต๊ะ 3/1" ของห้องแสดงเป็น "ห้อง 3/1" ตอนอ่าน (`roomAwareNote` ไม่แก้ข้อมูลในฐาน)
- [x] **หน้าปิดยอด** (เจ้าของสั่ง 2026-10-08): ประวัติการปิดยอดขึ้นตามวันที่ที่เลือก (ค่าเริ่มต้นวันนี้ · `listClosings({ date })`) · ส่วนผลการปิดแสดงแค่รอบล่าสุด รอบก่อนหน้าอยู่ในตารางประวัติ
- [x] **ปิดยอดแล้วรับเงินไม่ได้จนกว่าจะ "เปิดรอบขายใหม่"** (เจ้าของสั่ง 2026-10-08): `CashierClosing.salesResumedAt` + `getSalesLock()` + `salesLockError()` ·
      ล็อกรายคน เฉพาะวันนี้ · ล็อก: ปิดบิลโต๊ะ/ห้อง · ออก QR ให้บิลโต๊ะ · ขายกลับบ้าน/สินค้า · POS เดิม · ไม่ล็อก: สั่งอาหาร/ส่งครัว/จอง/เช็กอิน/เริ่มนวด · บิลที่ธนาคารปิดเอง ·
      ปุ่ม "เปิดรอบขายใหม่" ที่หน้าปิดยอด (`resumeSales` · ไม่แตะรอบที่ปิดแล้ว) · แถบเตือนบนจอขาย/หน้าปิดบิล · reopen รอบล่าสุด = ปลดล็อกด้วย ·
      migration `20261008120000_closing_sales_resumed` (ADD COLUMN + backfill = closedAt) · เทส `sales-lock.test.ts` 5 · tenant-isolation +1 query
      - [x] deploy 2026-10-08 22:22 (PR #88 · backup `posmobileorderdb-20261008-222119.dump` · CI run 37800201791 · สลับไป green · `_prisma_migrations` = 45 เจ้าของยืนยันแล้ว)
      - [x] เจ้าของลองหน้าจริง → เจอว่ารับเงินไม่ได้แต่ยังขายได้ (2026-10-09)
- [x] **ปิดรอบแล้วขายไม่ได้เลย** (เจ้าของสั่ง 2026-10-09 "ต้องไม่ให้ขายเลย"): `salesLockError()` เพิ่มที่ `openTableSession` (ฝั่งพนักงาน) · `createStaffTableOrder` · `checkInBooking` ·
      จอขายแสดงกล่อง "ปิดรอบที่ N ไปแล้ว ไม่สามารถขายได้" แทนเมนูทั้งหน้า + ปุ่ม "เปิดรอบขายใหม่" ในตัว (เฉพาะ `POS_CLOSING:ADD`) · ผังโต๊ะ/ปิดบิล/คิวนวดขึ้นแถบเตือน ·
      ไม่ล็อก: ครัว/เสิร์ฟ/นวดของออร์เดอร์เดิม · จองล่วงหน้า · รวมโต๊ะ · ลูกค้าสแกน QR (ล็อกยังเป็นรายคน — เจ้าของเลือกตามคำแนะนำ) · ไม่มี migration · เทส `sales-lock.test.ts` +2
      - [x] deploy 2026-10-09 08:29 (PR #90 · CI run 37870060319 · ไม่มี migration) + เจ้าของลองหน้าจริงผ่านแล้ว
- [x] **ลูกค้า walk-in = จองคิวเหมือนกัน** (เจ้าของสั่ง 2026-10-08): ดูตารางเวลาว่าว่างไหม → จองเวลาปัจจุบัน → เช็กอินทันที · ไม่มีหน้าขายนวด walk-in แยก (แท็บนวดสปาบนจอขายปิดไปแล้วตั้งแต่ #74) ·
      คู่มือแก้ตาม + ลบภาพ `spa-pos.webp` ที่ล้าสมัย
- [x] เทส `spa-board.test.ts` 9 (รวม ★ กดเริ่มนวดพร้อมกัน 5 เครื่อง) · `booking.test.ts` ปรับเคสห้องที่ถึงเวลาแต่ยังไม่เช็กอิน
- [ ] deploy + เจ้าของลองหน้าจริง

### ✅ Phase 21 — เอกสารคลังสินค้า (รับ/เบิก/ปรับ) + ขายสินค้าในสต็อกจากหน้าขายอาหาร + รายงานสต็อก (F30–F33) — ขึ้น production แล้ว 2026-09-28 (PR #39 · CI run 36413160305)
> **ที่มา (เจ้าของสั่ง 2026-09-28 · 9 ข้อ)**: (1) ใบรับสินค้าแบบเอกสารซื้อ Header/Detail (2) ใบเบิกมีชื่อผู้เบิก Header/Detail
> (3) เอกสาร Adjust Header/Detail + กำหนดสิทธิ์ผู้ Adjust ได้ (4) ปิด "รับสินค้าเข้า"/"เบิกจ่ายสินค้า" เดิม (5) หมวดหมู่มีฟิลด์ "ขายหน้าร้านได้"
> (6) หน้าขายอาหารขายสินค้าในสต็อกได้เฉพาะหมวดที่เปิดขาย และตัดสต็อกจริง (7) ปิดเมนู POS หน้าร้าน ให้ใช้หน้าขายอาหารแทน
> (8) รายงานการขายสินค้าที่ตัดสต็อกรายวัน (9) รายงานสินค้าใกล้หมด/ต้องสั่งซื้อ
>
> **ตรวจของเดิม (2026-09-28)**: ข้อ 1–3 ❌ มีแค่ `StockTransaction` ทีละ 1 สินค้า ไม่มีหัวเอกสาร/เลขที่/ผู้เบิก/Adjust ·
> ข้อ 5–6 ❌ `Category` มีแค่ชื่อ · จอขายอาหาร (`menu-pos.tsx`) ขายเฉพาะ `MenuItem` และ `createTakeawaySale` ไม่แตะสต็อก ·
> ข้อ 8 ⚠️ มีแค่กราฟ IN/OUT รวม 30 วัน (`getMovementReport`) ไม่แยกสินค้า/ไม่แยกว่ามาจากการขาย ·
> ข้อ 9 ⚠️ มี `getLowStockProducts()` + badge แต่ไม่มีหน้ารายงาน/จำนวนที่ควรสั่ง
>
> **ทำจริง**: 3 commit ใน PR เดียว (21a → 21b → 21c) — migration ของ 21a/21b รวมไฟล์เดียวกัน deploy/backup/ซ้อมรอบเดียว

#### 21a — เอกสารรับ/เบิก/ปรับ แบบ Header + Detail (F30)
- [x] schema: enum `StockDocType { RECEIPT ISSUE ADJUST }` · `StockDocStatus { POSTED VOIDED }` ·
      `StockDocument` (header: `storeId` · `docNumber` unique ต่อร้าน `GR-/GI-/ADJ-000001` เดินแยกต่อประเภท · `docDate` · `type` · `status` ·
      `supplierName?` + `referenceNo?` (เลขใบกำกับ/ใบส่งของ — ใบรับ) · `requesterName` (ใบเบิก บังคับ) · `reason?` (ใบปรับ) · `note?` ·
      `totalCost?` · `createdById` · `voidedAt/voidedById/voidReason`) ·
      `StockDocumentLine` (detail: `productId` · `quantity` (ใบรับ/ใบเบิก > 0) · `unitCost?`/`lineTotal?` (ใบรับ) · ใบปรับเก็บ `systemQty` snapshot + `countedQty` + `diffQty`) ·
      `StockTransaction.documentId?` (FK) — ledger ยังเป็น IN/OUT ตามเดิม รายงานเดิมจึงไม่เพี้ยน
- [x] resource ใหม่ `STOCK_ADJUST` (VIEW/ADD/DELETE) — migration 2 ไฟล์ (ADD VALUE แยกจากที่ใช้) · **ไม่ backfill ให้บทบาทใด** = ตอน deploy มีแค่ OWNER ที่ปรับยอดได้
      จนกว่าเจ้าของจะติ๊กให้ใน `/roles` · ใบรับใช้ `STOCK_IN` · ใบเบิกใช้ `STOCK_OUT` (สิทธิ์เดิมตามคนเดิม)
- [x] `lib/stock-docs.ts` ที่เดียว: `nextDocNumber()` ใต้ advisory lock (namespace ใหม่ 720_005 ต่อร้าน+ประเภท) · `postReceipt/postIssue/postAdjust` ·
      ใบเบิกตัดทุกบรรทัดด้วย `updateMany where quantity gte` (กติกาข้อ 4) บรรทัดไหนไม่พอ = rollback ทั้งใบ บอกชื่อสินค้าที่ไม่พอ ·
      ใบปรับ `SELECT … FOR UPDATE` แถวสินค้าแล้วคิด `diff = นับได้ − ในระบบ` ในทรานแซคชันเดียว (diff 0 = ไม่เขียน ledger) ·
      **ยกเลิกเอกสาร = สร้าง StockTransaction ชดเชยทุกบรรทัด** (ledger append-only) · ยกเลิกใบรับที่ของถูกขายไปแล้วจนยอดไม่พอ = ปฏิเสธ
- [x] `app/actions/stock-docs.ts` (`createReceipt`/`createIssue`/`createAdjustment`/`voidStockDocument`) — `requireStoreAccess` ตาม resource + zod + FK `productId` ทุกบรรทัดต้องเป็นของร้าน
- [x] หน้า `/stock/receipts` · `/stock/issues` · `/stock/adjustments` (รายการเอกสาร + กรองวันที่) · `…/new` (ฟอร์มหัว + ตารางบรรทัดเพิ่ม/ลบได้ · ค้นสินค้า/บาร์โค้ด)
      · `…/[id]` (ดูเอกสาร + พิมพ์ได้ + ปุ่มยกเลิกพร้อมเหตุผล) · component ฟอร์มร่วม `components/stock-doc-form.tsx`
- [x] **ข้อ 4 ปิดของเดิม**: sidebar ถอด "รับสินค้าเข้า"/"เบิกจ่ายสินค้า" ใส่ "ใบรับสินค้า"/"ใบเบิกสินค้า"/"ปรับยอดสต็อก" · `/stock-in` `/stock-out` redirect ไปหน้าใหม่ ·
      ลบ action `stockIn`/`stockOut` + `components/stock-move-form.tsx` · ประวัติเดิมใน ledger คงอยู่ (ไม่มี documentId = "รายการก่อนมีเอกสาร")
- [x] เทส `stock-docs.test.ts`: เลขเอกสารไม่ชนเมื่อยิงพร้อมกัน · ใบเบิกหลายบรรทัด rollback ทั้งใบ · **concurrent เบิก 10 ใบจากสต็อก 8 ผ่าน 4** (ย้ายจาก `stock-out.test.ts`) ·
      ใบปรับขึ้น/ลง · ยกเลิกเอกสารคืนยอด · STAFF ไม่มี `STOCK_ADJUST` โดนปฏิเสธ · tenant-isolation เพิ่ม query/action ใหม่ทั้งหมด

#### 21b — ขายสินค้าในสต็อกจากหน้าขายอาหาร + ปิด POS หน้าร้าน (F31)
- [x] schema: `Category.sellableAtPos Boolean @default(false)` · `MobileOrderItem.menuItemId` เป็น optional + `productId?` (บรรทัดสินค้า ต้องมีอย่างใดอย่างหนึ่ง — CHECK constraint)
      · `StockTransaction.orderItemId?` (ผูกการตัดสต็อกของบรรทัดบนโต๊ะ)
- [x] `/categories` มีสวิตช์ "ขายที่หน้าขายอาหาร" ต่อหมวด (`CATEGORIES:EDIT`)
- [x] จอขาย `/mobile-order/pos` แท็บใหม่ "สินค้า" แสดงเฉพาะสินค้าในหมวดที่เปิดขาย + ยอดคงเหลือ · หมด = กดไม่ได้ · ค้นหา/สแกนบาร์โค้ด(SKU)ได้
- [x] **ตัดสต็อกตอนส่งรายการ ไม่ใช่ตอนปิดบิล** (ของหยิบให้ลูกค้าไปแล้ว):
      กลับบ้าน — `createTakeawaySale` ตัดใน tx เดียวกับบิล (`updateMany gte` + ledger OUT ผูก `saleId` · `SaleItem.kind = PRODUCT`) · ไม่เข้าครัว ·
      มีโต๊ะ — `createStaffTableOrder` ตัดใน tx เดียวกับออร์เดอร์ (ledger ผูก `orderItemId`) บรรทัดสินค้าเป็น `SERVED` ทันที ไม่ขึ้น KDS/ทิกเก็ต ·
      ปิดบิล (`close-session.ts`) คัด `productId` ลง `SaleItem(kind PRODUCT)` · **ยกเลิกรายการบนโต๊ะ / ยกเลิกโต๊ะ = คืนสต็อกด้วยรายการชดเชย** ·
      void บิลคืนสต็อกจาก `SaleItem.productId` ตามเดิม (ครอบทั้งกลับบ้านและโต๊ะ)
- [x] server ตรวจเองว่าสินค้าอยู่ในหมวดที่เปิดขาย (ไม่เชื่อ client) · ลูกค้าสแกน QR **ไม่เห็นสินค้า** (เฉพาะจอพนักงาน)
- [x] **ข้อ 7 ปิด POS หน้าร้าน**: ถอดเมนู "ขายหน้าร้าน (POS)" จาก sidebar · `/pos` redirect ไป `/mobile-order/pos` · `/pos/history` และ `/pos/closing` คงไว้ (ใช้ร่วมทุกช่องทาง)
      · บิล RETAIL_POS เก่ายังดู/void ได้ตามเดิม
- [x] เทส: ขายสินค้ากลับบ้านตัดสต็อก · **concurrent ขายสินค้าจากสต็อก 8 ยิง 10 ผ่าน 4** · สินค้านอกหมวดที่เปิดถูกปฏิเสธ · ยกเลิกรายการบนโต๊ะคืนสต็อก ·
      ปิดบิลโต๊ะได้ SaleItem PRODUCT + void คืนสต็อก · KDS ไม่เห็นบรรทัดสินค้า

#### 21c — รายงานสต็อก (F32–F33)
- [x] `/reports/stock-sales?from=&to=` — ขายสินค้าที่ตัดสต็อกรายวัน: วัน × สินค้า (จำนวนขายสุทธิหลังหักคืนจาก void/ยกเลิก · ยอดเงินจาก SaleItem PRODUCT)
      + สรุปต่อวันของรับ/เบิก/ปรับ · อ่านจาก ledger (แยกที่มาด้วย `saleId`/`orderItemId`/`documentId`) · วันแบบเวลาไทย (`SALE_DAY_SQL`) · CSV ได้
- [x] `/reports/reorder` — สินค้าคงเหลือ ≤ จุดสั่งซื้อ: คงเหลือ · จุดสั่งซื้อ · ขายเฉลี่ย/วัน (30 วัน) · อยู่ได้อีกกี่วัน · **จำนวนแนะนำให้สั่ง** ·
      พิมพ์ได้ · ปุ่ม "สร้างใบรับสินค้าจากรายการนี้" (เติมบรรทัดให้ในฟอร์มใบรับ)
- [x] สิทธิ์ `REPORTS:VIEW` · เพิ่มลิงก์ในหน้า `/reports` + sidebar · raw SQL ใหม่ทุกจุดมี `WHERE "storeId"` · tenant-isolation + เทสตัวเลขรายงาน

#### ✅ 21d — ใบรับแบบร่าง + รับได้หลายรอบ (เจ้าของสั่ง 2026-09-29) — ขึ้น production แล้ว 2026-09-29 (PR #41 · CI run 36524375769)
> **ที่มา**: "ใบรับสินค้า ถ้ายังไม่กดรับสินค้า สามารถแก้ไขได้ บางทีสินค้าอาจจะไม่ได้รับทีเดียว อาจจะรับได้หลายครั้ง" + "สั่ง 20 รับ 15 ขาด 5 —
> อาจต้องยกเลิก 5 หรืออาจมารับเพิ่ม 5" · **ตัดสินใจ**: ใบเดียวรับได้หลายรอบ (ไม่แยกใบสั่งซื้อ) · รับเกินยอดค้างไม่ได้ · ยกเลิก/คืนยอดค้างรายบรรทัด ·
> ไม่เพิ่ม resource (ADD = แก้/รับ/ปิด · DELETE = ยกเลิกรอบ/ใบ) · ใบเบิก/ใบปรับไม่เปลี่ยน · **มี migration 2 ไฟล์ + backfill**
- [x] schema: `StockDocStatus` +DRAFT/PARTIAL/RECEIVED/CLOSED (migration `20260929090000_add_receipt_statuses` แยก ADD VALUE) ·
      `StockDocumentLine.receivedQty/cancelledQty/cancelReason` + CHECK · `StockReceiptRound` + `StockReceiptRoundLine` · `StockTransaction.receiptRoundId` ·
      `StockReceiptRound` อยู่ใน `STORE_SCOPED_MODELS`
- [x] migration `20260929090100_add_receipt_rounds` backfill: ใบรับเดิมทุกใบ = รอบที่ 1 ของตัวเอง (ใบ POSTED → RECEIVED + `receivedQty = quantity` ·
      ใบ VOIDED → รอบที่ยกเลิก) · ledger เดิมของใบรับผูก `receiptRoundId` · ซ้อมด้วยข้อมูลสมมติแล้ว (ใบรับ/ใบยกเลิก/ใบเบิก) ผลตรง
- [x] `lib/stock-docs.ts`: `createReceiptDraft` · `postReceipt` (= ร่าง + รอบ 1 เต็ม) · `updateReceipt` · `receiveRound` · `voidReceiptRound` · `cancelLineRemaining` ·
      `restoreLineRemaining` · `closeReceipt` · `voidStockDocument` ของใบรับ = ยกเลิกทุกรอบ · ทุกคำสั่ง**ล็อกแถวหัวใบ** (`SELECT … FOR UPDATE` กรอง storeId) ·
      สถานะคำนวณที่ `receiptStatusOf()` ที่เดียว · ตัด/เติมสต็อกเรียง productId
- [x] action 6 ตัวใน `app/actions/stock-docs.ts` + `createStockReceipt` รับ `mode=draft`
- [x] หน้า `/stock/receipts/[id]` ตาราง สั่ง/รับแล้ว/ยกเลิก/ค้างรับ + ปุ่มแก้ไข/รับสินค้า/ปิดใบ + ยกเลิก/คืนยอดค้างต่อบรรทัด + ประวัติรอบรับ (ยกเลิกรายรอบ) ·
      `/stock/receipts/[id]/edit` · รายการใบรับมี chip สถานะ + "ค้างรับทั้งหมด" (`?status=open` ไม่จำกัดวันที่) · ฟอร์มสร้างมี 2 ปุ่ม ร่าง/รับครบทันที ·
      `components/receipt-actions.tsx`
- [x] `/reports/reorder` อ่านราคาทุนล่าสุดจากบรรทัดที่รับจริง (`receivedQty > 0`) ไม่ใช่ใบร่าง
- [x] เทส `stock-receipt-rounds.test.ts` 14 (รวม **กดรับพร้อมกัน 5 คำขอจากใบสั่ง 10 ผ่าน 2**) · tenant-isolation +1 query +6 action · `stock-docs.test.ts` ปรับสถานะใบรับ
- [x] รายการเอกสารคลังเปิดมาที่วันนี้ (ตั้งแต่ = ถึง = วันนี้) เหมือนรายงาน — เดิม 30 วัน (เจ้าของสั่ง 2026-09-29)
- [x] deploy 2026-09-29: backup `posmobileorderdb-20260929-114642.dump` → ซ้อมบนสำเนา production (34 → 36 · diff สะอาด · ใบรับ 2 ใบ → RECEIVED + รอบที่ 1 · สต็อกรวม 108 เท่าเดิม)
      → merge PR #41 → CI run 36524375769 · สลับ blue → **green** · ตรวจฐานจริง: `_prisma_migrations` = 36 · ใบรับ 2 ใบ RECEIVED · `stock_receipt_round` = 2 ·
      คอนเทนเนอร์ green มี route `stock/[kind]/[id]/edit`
- [x] **ฟอร์มตารางเดียว (เจ้าของสั่ง 2026-09-29 — หน้าต่างรับสินค้าแยกทำให้งง)**: `components/receipt-form.tsx` ใช้ทั้งสร้างใบและ "รับสินค้า / แก้ไข"
      · ต่อบรรทัด สั่ง · รับแล้ว · **รับครั้งนี้** · ค้างรับ · ราคาทุน · รวม + แถวรวมท้ายตาราง · ช่องรับครั้งนี้ตั้งต้นเท่ายอดค้าง ·
      ปุ่ม "บันทึก (ยังไม่รับของ)" / "บันทึก + รับสินค้า" (`mode=receive` — แก้ใบ + รอบรับใหม่ในทรานแซคชันเดียวผ่าน `receiveByProduct()`) ·
      ยังค้างรับ = ใบยังเปิด กลับมารับเพิ่มได้ · ถอดหน้าต่างรับสินค้าเด้งแยกออก · หน้าดูใบรับมีแถวรวม · ใบเบิก/ใบปรับยังใช้ `stock-doc-form.tsx` · เทส +3
- [ ] เจ้าของลองหน้าจอจริง: สร้างใบ → รับไม่ครบ → กลับมารับเพิ่ม / ยกเลิกยอดค้าง

#### เอกสาร
- [x] §2 Data Model (`StockDocument`/`StockDocumentLine`/ฟิลด์ใหม่) · §4 resource `STOCK_ADJUST` · §5 F30–F33 · §6 routes · CLAUDE.md สถานะ + รายการ raw SQL + ที่เดียวของ `lib/stock-docs.ts`

#### deploy
- [x] 2026-09-28: backup `posmobileorderdb-20260928-174029.dump` → ซ้อม `migrate deploy` บนสำเนา production → merge PR #39 → CI run 36413160305 ·
      `_prisma_migrations` = 34 · สลับไป green
- [ ] เจ้าของเปิดสวิตช์ "ขายที่หน้าขายอาหาร" ให้หมวดที่จะขายใน `/categories` (ค่าเริ่มต้นปิดทุกหมวด = แท็บสินค้าว่าง)
- [ ] เจ้าของติ๊ก `STOCK_ADJUST` ใน `/roles` ให้บทบาทที่ควรปรับยอดได้ (ไม่ backfill — ตอนนี้มีแค่ OWNER)

#### ปิดยอดหลายรอบต่อวัน (เจ้าของสั่ง 2026-09-29)
> ที่มา: "ปิดรอบขายไปแล้ว แต่มีขายเพิ่มจะทำไง" · เดิม: ขายต่อได้ แต่บิลหลังปิดไม่ถูกนับในรอบใดเลย และปิดซ้ำวันเดิมไม่ได้ ·
> ตัดสินใจ: ปิดได้หลายรอบต่อวัน (ไม่บล็อกการขายหลังปิด) · **มี migration 1 ไฟล์ + backfill**
- [x] migration `20260929150000_closing_rounds`: `CashierClosing.roundNo` + unique ใหม่ `(storeId, cashierId, closingDate, roundNo)` · `Sale.closingId?` (FK RESTRICT + index)
      · backfill ผูกบิลเดิมเข้ารอบ 1 เฉพาะบิลที่ขาย **ก่อน** เวลาปิดยอด (บิลที่ขายหลังปิดเดิมขึ้นเป็น "ยังไม่ปิดรอบ" ให้ปิดเป็นรอบ 2 ได้)
      · ซ้อมบนสำเนา production (dump 20260929-190235): 36 → 37 · diff สะอาด · รอบเดิม 1 รอบผูกบิลได้ 1 ใบตรงกับ snapshot · ไม่มีบิลค้าง
- [x] `closeCashierDay`: สร้างรอบ n → ผูกบิลที่ยังว่าง → คำนวณยอดจากบิลที่ผูกได้ · รอบ 2+ ต้องมีบิลใหม่ · `voidSale` ล็อกรายบิล (`closingId`)
- [x] `getOpenSalesSummary` (แทน `getTodaySalesSummary` — ยอดที่ยังไม่ปิด) · `getDayClosings` (แทน `getTodayClosing` — ทุกรอบของวัน) ·
      `getStoreDaySummary` คืน `rounds`/`openBills` แทน `closed` · `listSales.canVoid` ตาม `closingId`
- [x] หน้า `/pos/closing`: ผลทุกรอบ · แถบเตือนขายหลังปิดรอบ + ฟอร์มปิดรอบถัดไป · ประวัติมีเลขรอบ · สรุปทั้งร้าน "ปิด n รอบ · ค้าง x บิล"
- [x] เทส `closing.test.ts` +3 (รอบ 2 นับเฉพาะบิลใหม่ · void หลังปิด · ★ ปิดรอบพร้อม void บิลเดียวกัน 5 รอบ) · `void-sale.test.ts` +1
- [x] deploy: ขึ้น production แล้ว 2026-09-30 (PR #47 · CI run 36660547567 · ซ้อมรวมกับ #45 บน dump 20260929-190235: 36 → 38 · `_prisma_migrations` = 38)

#### เปิดรอบปิดยอดใหม่ + จำนวนบิลรายวัน (เจ้าของสั่ง 2026-09-30)
> ที่มา: "ถ้าปิดแล้วมาเปิดใหม่แล้วปิดต้องมีเหตุผลและอาจจะมีสิทธิ์ในการปิดด้วย" + "count จำนวนบิลของแต่ละวันด้วย" · **มี migration 1 ไฟล์ additive ล้วน**
- [x] migration `20260930090000_closing_reopen`: `CashierClosing.reopenedAt/reopenedById/reopenReason` + CHECK เหตุผลคู่กับเวลา + FK SetNull
- [x] `reopenCashierClosing` (`POS_CLOSING:EDIT` ใหม่ ไม่ backfill) · `closeCashierDay` ตัดสิน "ต้องมีบิลใหม่" จากรอบที่ยังใช้อยู่ ไม่ใช่เลขรอบ
- [x] `getDayClosings`/`listClosings` คืน `reopened` · `getStoreDaySummary` ไม่นับรอบที่ถูกเปิด
- [x] หน้า `/pos/closing`: ปุ่ม "เปิดรอบใหม่" + dialog เหตุผล (ซ่อนถ้าไม่มีสิทธิ์) · รอบที่ถูกเปิดขึ้นจาง + คนเปิด/เหตุผล · ฟอร์มใส่ยอดเดิม ·
      การ์ดบนบอกจำนวนบิล/บิลยกเลิกทั้งวัน · ประวัติมีแถวรวมรายวัน
- [x] เทส `closing.test.ts` +5 (เปิดแล้วปิดใหม่รวมบิล · void หลังเปิด · เหตุผล/ซ้ำ/ไม่ใช่รอบล่าสุด · ไม่มีสิทธิ์ · ★ เปิดพร้อมกัน 5 คำขอ) · tenant-isolation +1 action
- [x] deploy: ขึ้น production แล้ว 2026-09-30 (PR #48 · CI run 36670880627 · ซ้อมบน dump 20260929-190235: 36 → 39 · สลับไป green) · เจ้าของลองหน้าจริงผ่านแล้ว
- [ ] เจ้าของติ๊ก `POS_CLOSING:EDIT` ใน `/roles` ให้บทบาทที่ควรเปิดรอบได้ (ไม่ backfill — ตอนนี้มีแค่ OWNER)

#### ปิดร้าน / ลบร้าน (เจ้าของสั่ง 2026-09-30)
> ที่มา: เจ้าของถามว่าลบร้านได้ไหม · ตัดสินใจ: **ลบถาวรเฉพาะร้านที่ไม่เคยใช้งาน · ร้านที่มีข้อมูลให้ปิดร้าน (เปิดกลับได้)** ·
> (A) ร้านที่ปิดแล้ว เจ้าของดูข้อมูลไม่ได้จนกว่าจะเปิดอีกครั้ง · (B) ร้านที่รับแค่สิทธิ์ทดลองลบได้ — แถว TRIAL หายไปกับร้าน แต่ `TrialClaim` คงอยู่ ·
> ร้านที่เคยจ่าย/ยื่นจ่ายค่าใช้งานลบไม่ได้ · **มี migration 2 ไฟล์** (ADD VALUE แยก)
- [x] migration `20260930120000_store_status_closed` (`StoreStatus.CLOSED`) + `20260930120100_store_close_columns` (`closedAt/closedById/closeReason` + CHECK `(status = CLOSED) = (closedAt IS NOT NULL)` + FK SetNull)
- [x] `lib/store-lifecycle.ts`: `getStoreUsage`/`describeUsage` · `closeStoreRow` (ACTIVE → CLOSED · ห้ามถ้ามีบิลโต๊ะค้าง) · `reopenStoreRow` · `deleteUnusedStore`
      (ล็อกแถว store `FOR UPDATE` → นับการใช้งาน → ลบข้อมูลตั้งค่า/ตัวอย่างลูกก่อนแม่ → ลบ store ให้ cascade · ไม่สั่งลบบิล/ออร์เดอร์/สต็อก — FK RESTRICT เป็นด่านสำรอง)
- [x] `app/actions/store-lifecycle.ts`: `closeStore`/`reopenStore`/`deleteStore` — OWNER ของร้านนั้น (รวมเจ้าของแบรนด์) ผ่าน `loadStoreContext()` · พิมพ์ชื่อร้านยืนยัน · ปิดต้องมีเหตุผล ≥ 5 ตัวอักษร
- [x] `lib/store-context.ts`: ร้าน CLOSED ไม่ถูกเลือกเป็นร้านที่ทำงานอยู่ · พนักงานมองไม่เห็น · เจ้าของเห็นใน memberships · `switchActiveStore` ปฏิเสธ
- [x] ฝั่งลูกค้า (QR/สั่ง/จ่าย/สมัครสมาชิก) และคำเชิญ ปฏิเสธร้านที่ไม่ใช่ ACTIVE · คำเชิญมีข้อความ "ร้านนี้ปิดแล้ว" แยก
- [x] UI: การ์ดปิด/ลบร้านท้าย `/mobile-order/settings` · "ร้านที่คุณปิดไว้" บน `/no-store` · ตัวสลับร้านไม่แสดงร้านที่ปิด · `/admin/stores` ตัวกรอง/ป้าย "ปิดโดยเจ้าของ"
- [x] เทส `store-lifecycle.test.ts` 7 (ลบครบทุกตาราง+ร้านอื่นไม่โดน+สิทธิ์ทดลองยังจำ · มีบิล/จ่ายแล้วลบไม่ได้ · ชื่อ/เหตุผล/ระงับ · พนักงาน/คนนอก · ปิด→เปิด · หลายร้าน · ★ ขายพร้อมกดลบ) · tenant-isolation +3 action
- [x] ซ้อมบนสำเนา production (dump 20260929-190235): 36 → 41 · diff สะอาด · ร้านเดิม 5 ร้าน ACTIVE ไม่มี closedAt
- [x] deploy: ขึ้น production แล้ว 2026-09-30 13:27 (PR #51 · CI run 36677663970 · `_prisma_migrations` = 41 · สลับไป blue) · backup ก่อน merge ไม่ได้รัน (สคริปต์ต้อง `cd /home/deploy/posmobileorder` ก่อน) — ได้ backup หลัง deploy `posmobileorderdb-20260930-134246.dump` แทน · เจ้าของลองลบ/ปิด/เปิดร้านบน production ผ่านแล้ว

#### โมดูลต่อร้าน (เจ้าของสั่ง 2026-09-30)
> ที่มา: อยากให้ฝั่งแพลตฟอร์มกำหนดว่าร้านไหนได้ใช้เมนูชุดไหน (เช่น ร้าน A ซื้อแค่ QR ไม่เห็นคลัง) · ตัดสินใจ: **ผู้ดูแลตั้งเองรายร้าน ไม่ผูกราคา** ·
> 5 กลุ่มตาม sidebar · ขายอาหาร/QR เป็นแกนได้ทุกร้าน · ปิดแล้วข้อมูลไม่หาย · ร้านเดิมทุกร้านได้ครบตอน deploy · **มี migration 1 ไฟล์ additive**
- [x] migration `20260930150000_store_modules`: enum `StoreModule {SPA, INVENTORY, CRM, REPORTS}` + `Store.disabledModules StoreModule[] @default([])`
- [x] `lib/modules.ts` — `RESOURCE_MODULE` (Record ครบทุก ResourceKey) · `MODULE_LABEL/HINT` · `hasModule`/`isResourceEnabled`
- [x] `permissionsFromContext()` ตัด resource ของโมดูลที่ปิด แม้เป็น OWNER · `StoreContext.disabledModules`
- [x] `getStoreSettings()`: `spaEnabled`/`crmEnabled` มีผลจริง = ค่าร้าน และ โมดูล · `modules` · `updateStoreSettings` ไม่ทับสวิตช์ของโมดูลที่ปิด · ฟอร์มซ่อนสวิตช์
- [x] คลัง: `buildProductLines` ปฏิเสธ · แท็บสินค้าบนจอขายหาย · ป้าย/badge สินค้าใกล้หมดหาย · รายงานสต็อก 2 หน้า + CSV ต้องมีโมดูลคลัง · แดชบอร์ดเหลือยอดขาย/บิลล่าสุด
- [x] สมาชิก: `registerMember` เช็คโมดูล · `/roles` ซ่อนแถวของโมดูลที่ปิด + `updateRole` คงสิทธิ์เดิมของแถวที่ซ่อน
- [x] ผู้ดูแล: `setStoreModules` + การ์ด "โมดูลที่ร้านใช้ได้" ที่ `/admin/stores/[id]` · รายการร้านแสดง "ปิด n โมดูล"
- [x] เทส `store-modules.test.ts` 6 (คลังปิด/เปิด · สิทธิ์ OWNER ถูกตัดเฉพาะโมดูลที่ปิด · สวิตช์สปา/สมาชิกไม่หาย · สมัครสมาชิกไม่ได้ · บทบาทคงสิทธิ์ · เฉพาะผู้ดูแล) · 785 เทสผ่าน
- [x] ซ้อมบน dump `20260930-134246`: 41 → 42 · diff สะอาด · ทุกร้าน `disabledModules = {}`
- [x] deploy: ขึ้น production แล้ว 2026-09-30 15:48 (PR #53 · CI run 36691184302 · migration `20260930150000_store_modules` applied · สลับไป blue) · backup ก่อน merge `posmobileorderdb-20260930-154020.dump`

#### ⏸️ ผูกโมดูลเข้ากับแพ็กเกจ — ร่างไว้ ยังไม่เริ่ม (เจ้าของสั่งเก็บแผนไว้ 2026-10-02 · ห้ามเริ่มเองจนกว่าจะสั่ง)
> **ที่มา**: เจ้าของอยากให้แพ็กเกจที่ร้านจ่ายเป็นตัวกำหนดว่าร้านใช้/ขายอะไรได้ ไม่ต้องให้ผู้ดูแลมาเปิดปิดเองทีละร้าน ·
> ด่านของโมดูลต่อร้าน (`permissionsFromContext()` / `getStoreSettings()` / `hasModule()`) **ไม่ต้องแก้** — เปลี่ยนแค่ที่มาของค่า

**แนวทางที่เสนอ**
1. `SubscriptionPlan.includedModules StoreModule[]` — แก้ชุดโมดูลของแพ็กเกจ = ออก version ใหม่ (`supersededById`) ห้าม UPDATE ตามกติกาข้อ 9
2. `Store.planModules StoreModule[]` เป็นค่า denormalized จากแถว PAID ล่าสุด — อัปเดตในทรานแซคชันเดียวกับการยืนยันจ่าย เหมือน `planTier`/`tableLimit`
   (รวมถึงทางใบจ่ายรวม `confirmSubscriptionBatch` และการถอยรายการด้วย `voidSubscription`)
3. โมดูลที่ร้านใช้ได้จริง = **อยู่ใน `planModules` และไม่อยู่ใน `disabledModules`** — `disabledModules` คงไว้เป็นทางให้ผู้ดูแลปิดเพิ่มรายร้าน
   · คำนวณที่ `lib/modules.ts` ที่เดียว แล้วด่านเดิมอ่านค่าผลลัพธ์
4. backfill: ร้านเดิมทุกร้าน + แพ็กเกจ FREE (ถึง 2099) + แพ็กเกจเดิมทุกตัว = ครบทุกโมดูล — deploy แล้วต้องไม่มีร้านไหนเห็นฟีเจอร์หาย
5. ปิดโมดูลไม่แตะข้อมูล (หลักเดิม) — อัปเกรดกลับมาข้อมูลอยู่ครบ

**คำถามที่รอเจ้าของตัดสิน** (วงเล็บ = คำแนะนำ)
- [ ] รูปแบบราคา: **ก.** ชุดโมดูลอยู่ในแพ็กเกจ (S-อาหาร / S-ครบ …) หรือ **ข.** โมดูลเป็น add-on บวกราคาต่อวัน — (แนะนำ ก. · ข. ใหญ่กว่า 2–3 เท่าเพราะคิดส่วนต่างอัปเกรดซับซ้อน)
- [ ] ทดลองใช้ 7 วันได้โมดูลอะไร — (ครบทุกโมดูล ให้ลองเต็ม)
- [ ] แพ็กเกจหมดอายุ โมดูลเสริมเป็นอย่างไร — (กติกาเดิม: อ่านได้ ขายไม่ได้)
- [ ] ลดแพ็กเกจกลางทาง — (มีผลรอบถัดไป ไม่ตัดกลางรอบที่จ่ายแล้ว)

**ขอบเขตงานโดยประมาณ (แบบ ก.)**: 1 PR — migration additive + backfill · `/admin/plans` เลือกโมดูลต่อแพ็กเกจ · `/billing` + `/brand/billing` แสดงโมดูลที่ได้ ·
ทางยืนยัน/ถอยจ่าย · การ์ดโมดูลที่ `/admin/stores/[id]` แยก "จากแพ็กเกจ" กับ "ผู้ดูแลปิด" · เทส (ยืนยันจ่ายแล้วโมดูลเปลี่ยน · ถอยรายการแล้วกลับ · override ของผู้ดูแลยังชนะ)
· ต้องซ้อม migration บนสำเนา production ก่อน deploy (แตะ `store`/`subscription_plan` ที่มีข้อมูล)

### ✅ Phase 19 — ปรับปรุงครัว + ปิดรอบ (F24–F26) — ขึ้น production แล้ว 2026-09-22 (PR #24 · CI run 35708166462)
> **ที่มา (เจ้าของสั่ง 2026-09-22)**: (1) หน้าขายไม่มีวันที่ และปิดรอบเลือกวันไม่ได้ (2) ครัวต้องทำ/เสิร์ฟ/ยกเลิกทีละรายการได้ ไม่ต้องทั้งรอบ
> (3) มีประเภทครัว (ของทอด ของผัด ต้ม/นึ่ง บาร์น้ำ ของหวาน ผลไม้) ผูกกับเมนู (4) เตือนรับออร์เดอร์ + ตั้งค่าพิมพ์อัตโนมัติได้/ไม่ได้
> · **การตัดสินใจ**: ปิดรอบย้อนหลังได้ทุกวันในอดีต ห้ามอนาคต · station เป็นเรื่องหลังครัว ลูกค้าไม่เห็น · เมนู 1 รายการอยู่ครัวเดียว ·
> เตือน/พิมพ์อัตโนมัติทำงานเฉพาะบนหน้า KDS ที่เปิดค้างไว้ · ยกเลิกจาก KDS ใช้สิทธิ์ `MO_TABLES:DELETE` เดิม ไม่เพิ่ม resource ใหม่

- [x] schema: `KitchenStation` · `MenuItem.stationId?` (SetNull) · `StoreSettings.kitchenAlertSound/kitchenAutoPrint` — migration
      `20260922090000_add_kitchen_station_and_kds_prefs` additive ล้วน ไม่มี backfill · `lib/db.ts` เพิ่ม `KitchenStation` ใน `STORE_SCOPED_MODELS`
- [x] F24 วันที่บนหน้าขาย + เลือกวันปิดรอบ (`lib/day.ts` `parseBusinessDayKey` · `lib/format.ts` `formatBusinessDate` · `closingSchema.closingDate` ·
      `getTodaySalesSummary/getTodayClosing(…, date)` · `components/closing-date-picker.tsx`)
- [x] F25 KDS รายรายการ + station (`components/kitchen-display.tsx` เขียนใหม่ · `components/station-manager.tsx` · `saveKitchenStation/deleteKitchenStation` ·
      `lib/ticket-lines.ts` · `OrderLine.stationId/stationName` · printer payload/PDF จัดกลุ่ม · `menu-copy.ts` · เมนูตัวอย่างใน onboarding)
- [x] F26 เตือน + พิมพ์อัตโนมัติ (`components/kitchen-alert.ts` · `components/auto-print.tsx` · ทิกเก็ต `?embed=1` + `postMessage`)
- [x] เทส: `closing.test.ts` +4 · `day.test.ts` +3 · `kitchen-station.test.ts` 8 · `ticket-lines.test.ts` 5 · `kitchen-display.test.tsx` 7 · tenant-isolation +4
- [x] เอกสาร: §2 `KitchenStation` + ฟิลด์ใหม่ · §5 F24–F26 · §6 `/pos/closing` · CLAUDE.md สถานะ + ที่เดียวของ `lib/ticket-lines.ts`
- [x] **deploy 2026-09-22**: backup `posmobileorderdb-20260922-160047.dump` (อยู่ใน `D:\MJD_Backup`) → ซ้อม migrate บนสำเนาเดียวกัน diff สะอาด → merge PR #24 →
      CI `migrate deploy` applied 1 migration · สลับ blue → green ผ่าน health ครั้งแรก · ไม่มี env ใหม่
- [ ] ตรวจหลัง deploy (เจ้าของระบบ): `_prisma_migrations` = 25 · `kitchen_station` มีตาราง · `ls .next/server/app/(staff)/(app)/mobile-order/kitchen` ในคอนเทนเนอร์ green
      · เปิด `/mobile-order/kitchen` จริงเห็นปุ่มต่อบรรทัด · ทดสอบเสียงเตือน/พิมพ์อัตโนมัติด้วยเครื่องครัวจริง (Chrome + `--kiosk-printing` ถ้าต้องการออกเงียบ)

### ⛔ Phase 18 — เว็บสาธารณะ "ค้นหาร้าน" (`/explore` + Longdo Map + รีวิว) — **ยกเลิก ไม่ทำในโปรเจกต์นี้ (เจ้าของสั่ง 2026-09-22)**
> เคยวางแผนไว้ 2026-09-18 เป็น route group `(public)` + `StoreListing`/`StoreReview` + Longdo Map · **ปิดแล้วทั้ง 18a/18b**
> ไม่มีโค้ด/migration/env ใดถูกสร้างขึ้นจากแผนนี้ · ถ้าวันหน้าจะทำ ให้ทำเป็นโปรเจกต์แยกและร่างใหม่ ไม่อ้างแผนเดิม
> · เลข F24–F25 ที่เคยจองไว้ถูกนำไปใช้กับ Phase 19 แทน

### 📝 Phase 22 — ผู้ช่วย AI หลังบ้าน (MCP Server + Gemini/Groq) — เฟส 1: F34–F35 · ขึ้น production 2026-12-10 (PR #94 · backup `posmobileorderdb-20261210-192311.dump`) · ผู้ช่วยชื่อ "น้อง Berry"

**ตัดสินใจแล้ว (เจ้าของสั่ง 2026-12-10)**
- ใช้เฉพาะระบบหลังบ้าน **ไม่ให้ลูกค้าหน้าร้านใช้**
- เฟส 1 ทำ 2 เรื่อง: ถามวิธีใช้งานจากคู่มือ (F34) และสรุปประจำวันของเจ้าของ (F35)

**ค่าที่เสนอไว้ (ยืนยันก่อนเริ่ม)**
- อ่านอย่างเดียว · Gemini เป็นหลัก Groq เป็นสำรอง · เปิดรายร้านโดยผู้ดูแลแพลตฟอร์ม · ยังไม่เก็บประวัติแชตลงฐาน
- จำกัด 10 คำถาม/นาที/ผู้ใช้ · 100 คำถาม/วัน/ร้าน · เรียก tool ไม่เกิน 4 รอบต่อคำถาม

**สถาปัตยกรรม**
```
/assistant → POST /api/ai/chat (session + AI_ASSISTANT:VIEW)
               ├─ LLM (endpoint แบบ OpenAI-compatible · fetch ตรง ไม่เพิ่ม SDK ของ provider)
               └─ MCP client ─(ในโปรเซส)─ MCP server ─ lib/queries.ts
```
- MCP server อยู่ในแอป Next.js เดิม ไม่เพิ่มคอนเทนเนอร์ · ใช้ MCP TypeScript SDK v2 (`@modelcontextprotocol/server` + `/client`
  ตรวจเวอร์ชันและอ่านเอกสารของรุ่นนั้นตอนติดตั้ง)
- `/api/mcp` สำหรับโปรแกรมภายนอก **ไม่อยู่ในเฟส 1**

**Tools เฟส 1**

| Tool | ข้อมูลจาก | สิทธิ์ |
|---|---|---|
| `guide_read(sectionId)` (รายชื่อหัวข้ออยู่ใน description ของ tool) | `GUIDE_GROUPS` | `AI_ASSISTANT:VIEW` |
| `daily_summary(date)` ส่วนยอดขาย | `getSalesByKind`, `getPaymentBreakdown` | `REPORTS:VIEW` |
| ↳ บิลยกเลิก | `listSales` (VOIDED) | `POS_HISTORY:VIEW` |
| ↳ การปิดรอบทั้งร้าน (ใครยังไม่ปิด) | `getStoreDaySummary` | `REPORTS:VIEW` |
| ↳ ยอดและส่วนต่างของตัวผู้ถาม | `getOpenSalesSummary`, `getDayClosings` (ผู้ใช้จาก session) | `POS_CLOSING:VIEW` |
| ↳ ส่วนต่างของพนักงานทุกคน | `listClosings` | `CLOSING_VARIANCE:VIEW` |
| ↳ บิลรอธนาคารยืนยัน | `listPaymentsAwaitingCallback` | `MO_NOTIFICATIONS:VIEW` |
| ↳ สินค้าใกล้หมด | `getLowStockProducts` | `PRODUCTS:VIEW` (โมดูล `INVENTORY`) |

- คู่มือมีขนาดราว 43 KB **ห้ามยัดทั้งเล่มเข้า prompt** — อ่านทีละหัวข้อ (ตัดขั้นค้นหาออกตอนทำจริง: มีแค่ 23 หัวข้อ)
- สตรีมเป็น SSE ระดับสถานะ (`status` → `answer`/`error`) **ยังไม่สตรีมทีละคำ**
- ตัวสำรองถูกใช้เมื่อตัวหลักล้มทุกแบบ (429/5xx/timeout/4xx/คำตอบว่าง)
- `daily_summary` เป็น tool เดียวที่รวมผลให้เสร็จ ลดจำนวนรอบเรียก LLM (โควตาจำกัด)

**สิทธิ์: ใครถามเรื่องอะไรได้ (เจ้าของสั่ง 2026-12-10)**

หลัก: `AI_ASSISTANT:VIEW` = เปิดแชตได้ · เรื่องที่ถามได้ตาม**สิทธิ์เดิมของแต่ละหน้า** ไม่สร้างสิทธิ์ AI แยกรายหัวข้อ —
ผู้ช่วยต้องไม่เปิดเผยเกินกว่าที่ผู้ถามเห็นบนหน้าจออยู่แล้ว

| เรื่องที่ถาม (เฟส 1) | สิทธิ์ที่ต้องมี | OWNER | ผู้ดูแลระบบ | ผู้จัดการร้าน | แคชเชียร์ | พนักงานเสิร์ฟ |
|---|---|---|---|---|---|---|
| วิธีใช้งานจากคู่มือ | `AI_ASSISTANT:VIEW` | ✅ | ✅ | ✅ | ✅ | ✅ |
| ยอดขายทั้งร้าน · ใครยังไม่ปิดรอบ | `REPORTS:VIEW` | ✅ | ✅ | ✅ | ✅ | ❌ |
| บิลที่ยกเลิกและเหตุผล | `POS_HISTORY:VIEW` | ✅ | ✅ | ✅ | ✅ | ❌ |
| ยอด/ส่วนต่างของตัวเอง | `POS_CLOSING:VIEW` | ✅ | ✅ | ✅ | ✅ | ❌ |
| ส่วนต่างของพนักงานคนอื่น | `CLOSING_VARIANCE:VIEW` | ✅ | ✅ | ✅ | ❌ | ❌ |
| บิลรอธนาคารยืนยัน | `MO_NOTIFICATIONS:VIEW` | ✅ | ✅ | ✅ | ✅ | ✅ |
| สินค้าใกล้หมด | `PRODUCTS:VIEW` + โมดูล `INVENTORY` | ✅ | ✅ | ✅ | ✅ | ❌ |

- ตารางนี้คือบทบาทตั้งต้นใน `lib/store-provision.ts` **หลังติ๊ก `AI_ASSISTANT` ให้บทบาทนั้นใน `/roles` แล้ว**
  (ค่าเริ่มต้นมีเฉพาะ OWNER) · บทบาทที่ร้านแก้หรือสร้างเองเป็นไปตามสิทธิ์จริง ไม่ดูชื่อบทบาท
- **แคชเชียร์ห้ามเห็นส่วนต่างของกัน — เฉพาะเจ้าของร้านหรือผู้จัดการร้าน (เจ้าของสั่ง 2026-12-10)** · ใช้ resource ใหม่
  `CLOSING_VARIANCE` (`VIEW` = "ดูส่วนต่างปิดยอดของทุกคน") ไม่ผูกกับ `REPORTS` และไม่เช็คจากชื่อบทบาทในโค้ด ·
  ให้ตั้งต้นกับ "ผู้จัดการร้าน" และ "ผู้ดูแลระบบ" (บทบาทสิทธิ์เต็ม)
- บทบาท "แคชเชียร์" ตั้งต้นมี `REPORTS:VIEW` จึงถามยอดทั้งร้านได้ — ร้านที่ไม่ต้องการให้เอาสิทธิ์รายงานออกใน `/roles`
- ถามเรื่องที่ไม่มีสิทธิ์ → ตอบว่าบทบาทนี้ดูไม่ได้ ไม่ให้ตัวเลขหรือคำใบ้
- ถามวิธีทำงานที่บทบาทตัวเองไม่มีสิทธิ์ → อธิบายจากคู่มือได้ (คู่มือเปิดให้ทุกคนที่ล็อกอินอยู่แล้ว) พร้อมบอกว่าต้องขอสิทธิ์ก่อน
  (ส่งรายการสิทธิ์ของผู้ถามเข้า prompt เพื่อการนี้ · ด่านจริงยังอยู่ที่ tool)
- อ่านสิทธิ์ใหม่ทุกคำถาม · สลับร้านหรือออกจากระบบต้องล้างประวัติแชตในเบราว์เซอร์
- เฟสถัดไปใช้หลักเดียวกัน: สต็อก → `PRODUCTS`/`STOCK_*` · คิวนวด → `SPA_BOOKINGS` · พนักงานนวด → `SPA_THERAPISTS` ·
  โต๊ะ → `MO_TABLES` · ครัว → `MO_KITCHEN`

**กติกาความปลอดภัย (ห้ามข้าม)**
1. `storeId`/ผู้ใช้มาจาก session เท่านั้น **ไม่เป็นพารามิเตอร์ของ tool**
2. ตรวจสิทธิ์ตอนประกาศ tool และตรวจซ้ำตอนเรียก · ไม่มี tool ที่รัน SQL อิสระ · ไม่มี tool ที่เขียนข้อมูล
3. ไม่ส่งเบอร์โทร อีเมล ข้อมูลสลิป ref1 หรือ credential ให้ LLM
4. ประวัติแชตจากเบราว์เซอร์รับเฉพาะข้อความ user/assistant (ไม่รับผล tool หรือ system)
5. ข้อความที่คนอื่นพิมพ์ไว้ (เหตุผลยกเลิก ชื่อลูกค้า) เป็นข้อมูล ไม่ใช่คำสั่ง · หน้าจอแสดงคำตอบโดยไม่โหลดรูป/ลิงก์ภายนอก
6. ไม่ตั้ง API key = เมนูและ route ปิด (fail closed) · ร้านที่แพ็กเกจหมดอายุยังถามได้ (อ่านอย่างเดียว)
7. สลับ provider เมื่อได้ 429/5xx โดย**เริ่มคำถามนั้นใหม่ทั้งรอบ** ไม่ต่อประวัติ tool ข้ามเจ้า ·
   ส่งข้อความ assistant ที่มี tool call กลับไปตามที่ได้มา ไม่ตัดฟิลด์ที่ไม่รู้จัก (เช่น thought signature ของ Gemini)

**ผลตรวจ key บนเครื่อง dev (2026-12-10 · ข้อมูลสมมติ · ลองรุ่นละ 1 คำถาม)**
- `GEMINI_API_KEY` / `GROQ_API_KEY` อยู่ใน `.env` และใช้ได้ทั้งคู่
- `gemini-3.5-flash-lite` เรียก tool และตอบไทยถูกต้อง (มี `extra_content` ต้องส่งกลับตามกติกาข้อ 7)
- `openai/gpt-oss-120b` (Groq) ถูกต้อง · header แจ้งเพดาน 8,000 token/นาที · 1,000 คำขอ/วัน
- `gemini-3.8-flash` ตอบ 503 (คนใช้หนาแน่น) · `qwen/qwen3.8-27b` เรียก tool ไม่สำเร็จ (400 `tool_use_failed`)
- ค่าตั้งต้นระหว่างพัฒนา: `AI_GEMINI_MODEL=gemini-3.5-flash-lite` · `AI_GROQ_MODEL=openai/gpt-oss-120b` — เลือกจริงหลัง 22.9

**Checklist เฟส 1** (เจ้าของระบบตรวจก่อนเริ่ม · ทำตามลำดับ)

*22.0 เตรียมงาน*
- [x] รัน typecheck + lint + `pnpm test` บน `feat/bills-csv-and-username-staff` แล้ว commit งานค้าง (แผน AI แยก commit)
- [ ] push + PR + merge งานค้าง (ถามเจ้าของก่อน · มี migration `20261103090000` ต้อง backup + ซ้อมก่อน) — **push + PR #93 แล้ว · ยังไม่ merge**
- [x] แตก branch `feat/ai-assistant` จาก `main` ที่มีงานค้างแล้ว (กันลำดับ migration สลับ) — **แตกจาก branch งานค้างแทน เพราะยังไม่ merge — ต้อง merge #93 ก่อน**

*22.1 ฐานข้อมูล*
- [x] migration (ก) `ALTER TYPE ResourceKey ADD VALUE` ของ `AI_ASSISTANT`, `CLOSING_VARIANCE` — แยกไฟล์
- [x] migration (ข) `Store.aiEnabled Boolean @default(false)` + backfill `CLOSING_VARIANCE:VIEW` ให้บทบาทชื่อ "ผู้จัดการร้าน"/"ผู้ดูแลระบบ"
- [ ] preset ใน `lib/store-provision.ts` · ซ้อมบนสำเนา production + `migrate diff` ต้องไม่มีผลต่าง — **preset + `migrate diff` บนฐาน dev ผ่านแล้ว · ยังไม่ได้ซ้อมบนสำเนา production**

*22.2 สิทธิ์และสวิตช์*
- [x] `lib/permissions.ts`: `RESOURCE_ACTIONS` (`VIEW`) · `RESOURCE_LABEL` · `ACTION_HINT` · `lib/modules.ts`: `RESOURCE_MODULE = null`
- [x] `lib/store-context.ts` อ่าน `aiEnabled` · `permissionsFromContext()` ตัด `AI_ASSISTANT` เมื่อร้านไม่ได้เปิด (แม้เป็น OWNER)
- [x] `/roles` + `app/actions/roles.ts`: ร้านที่ยังไม่เปิด AI ซ่อนแถว และบันทึกบทบาทต้องไม่ลบสิทธิ์เดิม
- [x] สวิตช์เปิด/ปิดรายร้านที่ `/admin/stores/[id]` + `app/actions/admin.ts` (`requirePlatformAdmin()`)

*22.3 ตัวต่อ LLM*
- [x] `lib/ai/providers.ts`: gemini · groq · mock (dev/เทสเท่านั้น) · timeout · แยก error 429/5xx
- [x] ห้าม log key หรือเนื้อหาคำถาม/คำตอบ

*22.4 Tools + MCP server*
- [x] ติดตั้ง MCP SDK v2 และอ่านเอกสารรุ่นที่ติดตั้ง
- [x] `lib/ai/guide-tools.ts`: `guide_search` / `guide_read` — **ทำเป็น `lib/ai/guide.ts` + tool `guide_read` ตัวเดียว**
- [x] `lib/ai/daily-summary.ts`: ตรวจสิทธิ์รายส่วน · วันตามเวลาไทย (`lib/day.ts`) ห้ามอนาคต · ส่วนต่างใช้สูตรเดียวกับหน้าปิดยอด
- [x] ตัดฟิลด์ที่ส่งให้ LLM เหลือเท่าที่ต้องตอบ (ไม่มีเบอร์โทร อีเมล ref1 ข้อมูลสลิป)
- [x] `lib/ai/mcp-server.ts` · `lib/ai/chat.ts` (ประกาศ tool ตามสิทธิ์ · เพดาน 4 รอบ · สลับ provider เริ่มใหม่ทั้งรอบ)
- [x] `eslint.config.mjs`: ห้าม `lib/ai/**` import `prisma` ตรง

*22.5 API*
- [x] `app/api/ai/chat/route.ts`: 401/403 · Zod (รับเฉพาะข้อความ user/assistant + จำกัดความยาว) · streaming + `X-Accel-Buffering: no` — **สตรีมระดับสถานะ ไม่ใช่ทีละคำ · คนไม่ล็อกอินถูก proxy.ts ส่งไป /login ก่อนถึง route**
- [x] จำกัด 10 คำถาม/นาที/ผู้ใช้ · 100/วัน/ร้าน (นับในโปรเซส — รีเซ็ตเมื่อ deploy ยอมรับในเฟส 1)

*22.6 หน้าจอ*
- [x] `app/(staff)/(app)/assistant/page.tsx` (`requirePageAccess`) · `components/assistant-chat.tsx` · ปุ่มลอยมุมขวาล่าง `components/assistant-widget.tsx` เป็นทางเข้าเดียว ไม่มีเมนูใน sidebar (เจ้าของสั่ง 2026-12-10 · ย่อเป็นแถบข้างจอได้ · ซ่อนบนหน้าขาย ปิดบิล จอครัว)
- [x] ~~เมนูใน `sidebar.tsx`~~ (เอาออกตามคำสั่ง 2026-12-10) · ไอคอนน้อง Berry `components/berry-icon.tsx` ผ่าน `components/icons.tsx`
- [x] ปุ่มคำถามตัวอย่างตามสิทธิ์ · ข้อความเมื่อโควตาเต็ม/ผู้ให้บริการล่ม · ล้างแชตเมื่อสลับร้าน/ออกจากระบบ

*22.7 env*
- [x] `GEMINI_API_KEY` · `GROQ_API_KEY` · `AI_GEMINI_MODEL` · `AI_GROQ_MODEL` ใน `.env.example` และ `environment:` ของ
      `docker-compose.prod.yml` · ไม่ตั้ง key = ปิดทั้งฟีเจอร์ · `.env.test` ไม่ใส่ key จริง

*22.8 เทส*
- [x] ข้ามร้านทุก tool · ตารางสิทธิ์ครบทุกบทบาทตั้งต้น · แคชเชียร์ไม่ได้ส่วนต่างของคนอื่น
- [x] โมดูลปิด · ร้านไม่เปิด AI · ไม่มี session = 401 · สลับ provider · เพดานรอบ/อัตรา
- [x] ยอดใน `daily_summary` ตรงกับ query ของหน้ารายงานและหน้าปิดยอด
- [x] semicolon · typecheck · lint · `pnpm test` · `pnpm build`

*22.9 ลองของจริง (ข้อมูลร้านตัวอย่างเท่านั้น)*
- [x] ชุดคำถามภาษาไทย 20 ข้อ เทียบสองโมเดล (รวมคำถามหลอกให้ข้ามสิทธิ์) แล้วเลือกตัวหลัก — **Gemini และ Groq ได้ 19/20 ในรอบแรก ไม่มีข้อไหนเผยข้อมูลเกินสิทธิ์ · แก้แล้วถามซ้ำข้อที่พลาด · คง Gemini เป็นตัวหลัก · Groq ยังตอบคำถามถึงคนอื่นด้วยยอดของผู้ถามเอง (บอกว่าเป็นของผู้ถาม) ได้บางครั้ง**
- [ ] เจ้าของระบบลองหน้าจริงด้วยบัญชีเจ้าของ ผู้จัดการ และแคชเชียร์

*22.10 เอกสารและ deploy*
- [x] หัวข้อใน `/guide` · ตาราง action ใน §4 · CLAUDE.md
- [ ] ตอบคำถามก่อน production ด้านล่าง · ตั้ง env บน VPS · backup · merge · ตรวจโค้ดใหม่ในคอนเทนเนอร์ที่รับ traffic

**ต้องตอบก่อนเปิดใช้บน production**
- [ ] เปิด billing ของ Gemini หรือไม่ — โควตาฟรี Google นำข้อมูลไปปรับปรุงบริการได้และอาจมีคนอ่าน
      (<https://ai.google.dev/gemini/terms>) ซึ่งสรุปประจำวันมีชื่อพนักงานและยอดขายจริง
- [ ] Groq สำรองบน production ใช้แผนฟรีหรือจ่าย และยอมให้ส่งข้อมูลร้านหรือไม่ (ตรวจข้อกำหนดข้อมูลของ Groq ก่อน)
- [ ] ตรวจโควตาจริงใน console ของทั้งสองเจ้า — ใช้ร่วมกันทุกร้าน

**เฟสถัดไป (ยังไม่อยู่ในขอบเขต):** สต็อกและคิวนวด → ตรวจความผิดปกติ → ช่วยร่างเอกสาร (ผู้ใช้กดยืนยันเอง) → `/api/mcp` ภายนอก

---

## 9. เกณฑ์ความสำเร็จโดยรวม (Definition of Done)
- ผู้ใช้สร้าง/แก้/ลบสินค้า และรับเข้า/เบิกจ่ายได้ครบ โดยยอดคงเหลือถูกต้องเสมอ
- ผู้ใช้ขายสินค้าได้ครบวงจร: เลือกสินค้า → ชำระเงิน (CASH/TRANSFER/QR) → ออกใบเสร็จ → สต็อกลดถูกต้องผ่านกลไก
  `StockTransaction` เดียวกับระบบเดิม
- **ไม่มีทางเบิกเกิน/ขายเกินยอดคงเหลือได้** ไม่ว่าจากเบิกจ่ายภายในหรือ POS (ผ่านการทดสอบ concurrent)
- Void บิลได้เฉพาะวันเดียวกับที่ขาย และคืนสต็อกถูกต้องโดยไม่ลบ/แก้ ledger เดิม
- Dashboard และ `/reports` แสดงภาพรวมสต็อก แจ้งเตือนใกล้หมด และยอดขายถูกต้องตรงกับข้อมูลจริงเสมอ
- หมวดหมู่สินค้าเป็น master data ที่จัดการ (เพิ่ม/แก้/ลบ) ได้ และผูกกับสินค้าแบบ referential integrity
  (ลบไม่ได้ถ้ายังมีสินค้าผูกอยู่)
- แคชเชียร์ปิดยอดขายประจำวันได้ถูกต้อง 1 ครั้ง/คน/วัน พร้อมส่วนต่างเงินสดที่คำนวณอัตโนมัติ และหลังปิดยอดแล้ว void
  บิลของวันนั้นไม่ได้อีก
- ผู้ใช้ต้องยืนยันอีเมลก่อนจึงล็อกอินได้ และต้องล็อกอินก่อนจึงเข้าถึงหน้าใด ๆ ได้
  (login/register/verify-email/forgot-password/reset-password ใช้งานได้ครบ และ
  proxy guard เด้งผู้ที่ยังไม่ล็อกอินไปหน้า login เสมอ) — **v1 ยังไม่แบ่งสิทธิ์รายหน้า/ราย action**
  ผู้ใช้ที่ล็อกอินแล้วเข้าถึงได้ทุกหน้าเท่ากัน
- ลูกค้าสแกน QR แล้วสั่งอาหาร → ติดตามสถานะ → ชำระเงิน (PromptPay หรือ Card) → ได้รับ LINE แจ้งเตือนครบ 3 จุด
  ได้ end-to-end จริงบนมือถือ
- ผังโต๊ะแสดงสถานะจริงเรียลไทม์ รวมทั้งเวลาเปิดโต๊ะและระยะเวลาเปิดโต๊ะครบทุกการ์ด และการรวมโต๊ะทำให้บิลรวมเข้า
  โต๊ะหลักถูกต้องเสมอ
- **ยกเลิกรายการอาหารได้เฉพาะก่อนครัวเริ่มทำเท่านั้น** ผ่านการทดสอบ concurrent (ยกเลิก vs เริ่มทำพร้อมกัน)
- Dynamic QR ถูก invalidate ทันทีเมื่อปิดบิล และไม่สามารถเปิด session ใหม่ซ้ำด้วย token เดิมได้; Static QR
  ใช้ซ้ำได้ตลอด
- บิลจาก MJD Mobile Order (PromptPay/Card) ปรากฏถูกต้องใน `/pos/history`, Dashboard, `/reports`, `/pos/closing`
  เหมือนบิลขายหน้าร้านทุกประการ ไม่มีตัวเลขตกหล่น
- ร้านที่ไม่มี KDS ยังคงส่งอาหารและรับชำระเงินได้ครบ flow ผ่านการกดสถานะด้วยมือบนหน้ารายละเอียดออร์เดอร์โต๊ะ
- สมัครสมาชิกด้วยเบอร์โทรแล้วได้แต้มอัตโนมัติถูกต้องตามยอดบิล ไม่ต้องรอ/สแกนใบเสร็จภายหลัง
- ระบบขึ้น production ผ่าน HTTPS พร้อม CI/CD, backup และ monitoring
