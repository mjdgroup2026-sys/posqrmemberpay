@AGENTS.md

# MJD Mobile Order — สมองของโปรเจกต์

ระบบคลังสินค้าเบิกจ่าย + ขายหน้าร้าน (Inventory + POS) ที่มี **2 ช่องทางขาย (channel) คู่ขนานกัน**:
POS หน้าร้าน (retail, `Sale.channel = RETAIL_POS`) กับ **MJD Mobile Order** (สั่งอาหารผ่าน QR Code สำหรับ
ร้านอาหารแบบ table service, `Sale.channel = MOBILE_ORDER`) ทั้งสองช่องทางปิดบิลเข้า `Sale`/`SaleItem` ชุดเดียวกัน
ไม่ใช่ระบบแยก — ดูหัวข้อ [MJD Mobile Order](#-mjd-mobile-order-phase-612) ท้ายไฟล์นี้

> ✅ **Phase 1–4, 2.5, 6–10 และ 12 เสร็จแล้ว** — คลังสินค้า, POS หน้าร้าน และ MJD Mobile Order ครบตั้งแต่
> ผังโต๊ะ · KDS · ทิกเก็ตครัวพิมพ์ผ่านเครื่องพิมพ์ PDF · ลูกค้าสแกน QR สั่งอาหารเอง · ชำระเงิน
> (พร้อมเพย์/บัตร) แล้วปิดบิลอัตโนมัติ · ตั้งค่าแบรนด์/ธีมร้าน · สมัครสมาชิกสะสมแต้ม ·
> เหลือ Phase 11 (LINE) และงานที่ต้องลงมือบน VPS ใน Phase 5 (ดู [สถานะการพัฒนา](#สถานะการพัฒนา))
>
> **dev server รันที่ port 3001** (`pnpm dev`) เพราะ container `pos-app` ของโปรเจกต์ POS_Shop เดิม
> ยึด 3000 อยู่ · `BETTER_AUTH_URL` ใน `.env` ต้องตรงกับ origin ที่ใช้จริงเสมอ ไม่งั้น Better Auth
> จะตอบ `INVALID_ORIGIN` ตอน sign-up/sign-in

**สัญญาอ้างอิงหลักคือ `Docs/spec.md`** — ทุกฟีเจอร์ ทุกกติกาธุรกิจ และ checklist ของแต่ละ Phase อยู่ในไฟล์นั้น
ทำงานเสร็จข้อไหนให้ติ๊ก checkbox ใน spec ด้วย

## ⏸️ งานที่ถูกกั้นไว้ — ห้ามเริ่มเอง

- ~~**Role-Based Permission** — นอกขอบเขต v1~~ → **ทำแล้ว**: matrix สิทธิ์ F1–F9 มาตั้งแต่ Phase 13 และ **Phase 16 (2026-09-16)
  ขยายครอบ MJD Mobile Order ครบ** (`MO_*`) — ดูกติกาข้อ 11 · บทบาทขั้นต่ำ `OWNER`/`STAFF` ต่อร้าน (`StoreMember.role`) เป็นคนละแกน
- **Phase 15b–15c (ตรวจสลิป / SCB ต่อร้าน)** — รอเจ้าของระบบเลือก provider/credential ก่อน ห้ามเริ่มเอง
- **ผูกโมดูลเข้ากับแพ็กเกจ** — ร่างไว้ใน `Docs/spec.md` §8 ใต้ "โมดูลต่อร้าน" (2026-10-02) · เจ้าของสั่งเก็บแผนไว้ ห้ามเริ่มเองจนกว่าจะสั่ง และต้องตอบคำถามที่ค้าง 4 ข้อก่อน
- **Phase 14–16** — ร่างไว้ใน `Docs/spec.md` §8 แล้ว (2026-09-14)
  · **Phase 13 (multi-tenant) merge + migrate production แล้ว 2026-09-15** (PR #1) · **Phase 14 แบ่งเป็น 3 PR:
  14a Onboarding (production แล้ว 2026-09-15, PR #2) → 14b Subscription (production แล้ว 2026-09-15, PR #3) →
  14c Brand (production แล้ว 2026-09-16, PR #4)** — **Phase 14 ปิดครบทั้งสามก้อนแล้ว**
  — ต้องทำตามลำดับ ห้ามข้าม และ migration ที่แตะข้อมูลจริงต้อง `pg_dump` + ซ้อมบนสำเนาก่อนเสมอเหมือนที่ทำกับ Phase 13

## 📧 ระบบอีเมล (ต่อ Resend แล้วใน Phase 5)

ฟังก์ชันส่งอีเมลต้องอยู่ที่ **`lib/mail.ts`** ที่เดียว (`sendVerificationMail` / `sendResetPasswordMail` / `sendStoreInviteMail`)
ส่งผ่าน Resend HTTP API ด้วย `fetch` — ไม่เพิ่ม dependency · `lib/auth.ts` เป็นแค่ผู้เรียก

| env | ค่า |
|---|---|
| `RESEND_API_KEY` | key จาก resend.com — **เว้นว่าง = dev พิมพ์ลิงก์ลง console, production throw** |
| `MAIL_FROM` | ต้องอยู่ใต้โดเมนที่ verify ไว้: `MJD Mobile Order <no-reply@mail.jayjayservices.com>` |
| `MAIL_REPLY_TO` | ไม่บังคับ |
| `SLIP_PROVIDER` / `SLIP_API_KEY` / `SLIP_API_BRANCH_ID` / `SLIP_MAX_AGE_MINUTES` | ตรวจสลิปอัตโนมัติ (Phase 15b โหมด ก+) — `mock` (dev/เทสเท่านั้น **ห้ามบน production**) · `easyslip` · `slipok` (+ branch id) · ไม่ตั้ง = ร้านเลือกโหมด `PROMPTPAY_SLIP` ไม่ได้ ระบบเหมือนเดิม · key เป็นของแพลตฟอร์ม โควตารวมทุกร้าน |
| `PAYMENT_CONFIG_KEY` | (Phase 15c) กุญแจ AES-256-GCM เข้ารหัส credential SCB ที่ร้านกรอกเอง — 32 ไบต์ base64url · ไม่ตั้ง = ร้านผูก SCB เองไม่ได้ (fail closed) แต่ร้าน `default` ยังใช้ `SCB_*` env เป็น fallback · **เปลี่ยนกุญแจ = credential ทุกร้านถอดไม่ออก** ห้าม rotate โดยไม่มีแผน |
| `PLATFORM_PROMPTPAY_ID` | **(2026-10-05) เป็นแค่ fallback แล้ว — ผู้ดูแลตั้งเลข+ชื่อบัญชีที่ `/admin/settings` (ตาราง `platform_setting` · อ่านผ่าน `getPlatformPromptPay()` ใน `lib/platform-settings.ts` เท่านั้น · ค่าในฐานชนะ env)** · พร้อมเพย์ของ "แพลตฟอร์ม" ที่ร้านโอนค่าใช้งานเข้า (Phase 14b) — **คนละเรื่องกับเลขพร้อมเพย์รับเงินลูกค้าของร้าน ซึ่งตั้งแต่ Phase 15a อยู่ในฐานข้อมูล (`StorePaymentConfig`) ไม่ใช่ env** (env `PROMPTPAY_ID` เดิมถอดออกแล้ว) · เว้นว่าง = หน้า `/billing` ไม่มี QR ให้สแกน |
| `CRON_SECRET` | secret ใน path `GET /api/cron/plan-expiry/<secret>` ที่ `ops/plan-expiry-cron.sh` ยิงวันละครั้ง (09:10) ส่งอีเมลเตือน 7/3/1 วัน · ≥ 16 ตัว · เว้นว่าง = 401 (แบนเนอร์ในแอปยังขึ้น) |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `AI_GEMINI_MODEL` / `AI_GROQ_MODEL` | ผู้ช่วย AI หลังบ้าน (Phase 22) — ไม่ตั้ง key ทั้งคู่ = ปิดทั้งฟีเจอร์ · Gemini หลัก Groq สำรอง · โควตาใช้ร่วมกันทุกร้าน · `AI_PROVIDER=mock` ใช้ได้เฉพาะ dev/เทส |
| `BETTER_AUTH_TRUSTED_ORIGINS` | origin เพิ่มเติมที่ยอมให้ล็อกอิน/ออกจากระบบ (คั่น comma · `lib/auth-origins.ts`) — production ไม่ตั้ง = เฉพาะ `BETTER_AUTH_URL` (ค่าที่ควรเป็น) · dev ยอม `localhost`/`127.0.0.1` พอร์ตเดียวกันให้เอง · IP ในวง LAN ต้องใส่เอง |
| `SIGNUP_OPEN` | `true` = ใครก็สมัครได้ (Phase 14a) · ไม่ตั้ง = allowlist `SIGNUP_ALLOWED_*` เดิม / ปิดสมัคร (fail closed) — **production ต้องตั้งเป็น `true` ตอน deploy 14a** · 🔥 **env ใหม่ทุกตัวต้องประกาศใน `environment:` ของ `docker-compose.prod.yml` ด้วย** ตั้งใน `.env` บน VPS อย่างเดียวไม่ถึงคอนเทนเนอร์ (compose ไม่ใช้ `env_file`) |

- **ห้ามพิมพ์ลิงก์ยืนยัน/รีเซ็ตรหัสผ่านลง log บน production** — ลิงก์คือ credential ชั่วคราว
- อีเมลใช้ **inline style + สี hex ดิบ** โดยตั้งใจ (mail client ไม่รองรับ `var()`) เป็นข้อยกเว้นเดียวของกติกาสี
- สมัครสมาชิกแล้ว **ต้องยืนยันอีเมลก่อนถึงล็อกอินได้** (`requireEmailVerification: true` — เปิดแล้ว) —
  ล็อกอินก่อนยืนยันได้ 403 code `EMAIL_NOT_VERIFIED` ซึ่งหน้า `/login` ดักไว้แล้วพร้อมปุ่มส่งอีเมลซ้ำ
- ปลายทางหลังกดลิงก์ในอีเมลคือหน้า `/verify-email` (public path ใน `proxy.ts` แล้ว) —
  `lib/auth.ts` เขียนทับ `callbackURL` ของ Better Auth ให้ชี้มาหน้านี้ ไม่งั้นผู้ใช้ถูกโยนไปหน้าแรก
  แล้วเดาเองว่ายืนยันสำเร็จหรือไม่
- ฟังก์ชันส่งอีเมลคืน `MailResult` ไม่ throw — ส่งไม่สำเร็จให้ log ไว้ ห้ามทำให้คำขอของผู้ใช้ล้มทั้งก้อน

## กติกาที่ห้ามละเมิด

1. **ห้ามใส่ semicolon** ในไฟล์ TypeScript/JavaScript ทุกไฟล์ (ยกเว้นโค้ดที่ generate เอง เช่น `generated/prisma/**`,
   `next-env.d.ts`) — ตรวจด้วย `/check`
2. **ทุกการเปลี่ยนยอดสต็อกต้องผ่าน `StockTransaction`** และเขียนใน `prisma.$transaction` เดียวกันกับการอัปเดต
   `product.quantity` เสมอ ห้ามแก้ `quantity` ตรง ๆ จากที่อื่น (รวมถึงฟอร์มแก้ไขสินค้า)
   · **(Phase 21) ทางใหม่ทุกทางขยับยอดผ่าน `takeStock`/`putStock` ใน `lib/stock-moves.ts` ที่เดียว** (เขียน ledger คู่ + ด่าน gte ให้เอง ·
   ผูกที่มาด้วย `saleId`/`documentId`/`orderItemId` — รายงาน F32 แยกประเภทจากสามคอลัมน์นี้) · เอกสารรับ/เบิก/ปรับอยู่ที่ `lib/stock-docs.ts` ห้ามลอก ·
   ตัดหลายสินค้าในทรานแซคชันเดียวต้องเรียงตาม `productId` เสมอ (กัน deadlock) · `createSale` เดิม (POS หน้าร้านที่ปิดเมนูแล้ว) ยังเขียน ledger เองแบบเก่า
3. **`StockTransaction` เป็น ledger แบบ append-only** — ไม่ลบ ไม่แก้ย้อนหลัง ถ้าต้องกลับรายการให้สร้างรายการชดเชยใหม่
4. **กันเบิก/ขายเกินสต็อกด้วย `updateMany` + `where: { quantity: { gte: n } }`** ไม่ใช่แค่ `if` ก่อนหน้า —
   เป็นด่านเดียวที่กัน race condition ได้จริงตอนมีคำขอพร้อมกัน · ต้องมีเทส concurrent พิสูจน์ (เช่น ยิงพร้อมกัน
   10 คำขอจากสต็อก 8 → ต้องผ่านแค่ 4 และยอดต้องไม่ติดลบ)
5. **ทุก Server Action ที่แตะข้อมูลต้องเรียก `requireStore()` เป็นบรรทัดแรก** (Phase 13 — เดิม `requireUser()`
   ซึ่งเหลือใช้เฉพาะข้อมูลของตัวผู้ใช้ เช่น โปรไฟล์) — ห้ามพึ่ง UI ที่ซ่อนปุ่มอย่างเดียว เพราะ Server Action ถูกเรียกตรงได้
   · แล้วทุก query ต้องผ่าน `forStore(storeId)` จาก `lib/db.ts` ไม่ใช่ `prisma` ตรง ๆ (ESLint บังคับใน
   `app/actions/**` และ `lib/queries.ts`) · **raw SQL ต้องเติม `WHERE "storeId" = ${storeId}` เอง** เพราะ
   extension ช่วยไม่ได้ · `findUnique` ด้วย id จากผู้ใช้ปลอดภัยเพราะ extension ยัด storeId เข้า where ให้ —
   แต่ **FK ที่รับจากฟอร์ม (เช่น `categoryId` · Phase 19–20: `stationId` ของเมนู/ห้อง · `therapistId` ในตะกร้า/มอบหมาย/การจอง · `skillIds` ของพนักงานนวด · `menuItemId`/`tableId` ของการจอง · Phase 21: `productId` ทุกบรรทัดของเอกสารคลังและตะกร้าสินค้าบนจอขายอาหาร) ต้องเช็คเองว่าเป็นของร้านนี้** (เทส `tenant-isolation` เคยจับได้)
   · เพิ่ม query/action ใหม่ต้องเพิ่มในตารางของ `__tests__/integration/tenant-isolation.test.ts` ไม่งั้นเทสแดง
   · **การค้นข้ามร้านทำได้ 4 ที่เท่านั้น** (Phase 13–14c): `lib/store-resolve.ts` (หาร้านจากค่าที่เดินทางออกนอกระบบ —
   qrToken / ref1 / invite token / อีเมลของตัวผู้ใช้ · **Phase 17a เพิ่ม `findAssetById()`** — `<img src="/api/assets/<id>">`
   อยู่ใน HTML ของหน้าลูกค้าที่ไม่มี session ตัวระบุจึงเหลือแค่ id · คืนเฉพาะไบต์รูป · **2026-09-29 เพิ่ม `findBrandAssetById()`** โลโก้แบรนด์
   `/api/brand-assets/<id>` เหตุผลเดียวกัน — ตาราง `brand_asset` ผูก `ownerId` ไม่มี storeId · สาขาที่ไม่ตั้งโลโก้เองใช้โลโก้แบรนด์ผ่าน
   `getStoreSettings().displayLogoUrl`), `lib/admin-queries.ts` (ชั้นอ่านของผู้ดูแลแพลตฟอร์ม
   ต้องผ่าน `requirePlatformAdmin()` ก่อนเสมอ อ่านอย่างเดียว), `lib/plan-queries.ts` (แพ็กเกจ = ข้อมูลอ้างอิงของ
   แพลตฟอร์ม ไม่มี storeId · `lib/platform-settings.ts` + `app/actions/platform-settings.ts` ค่าตั้งของแพลตฟอร์มก็เหตุผลเดียวกัน 2026-10-05) และ `lib/brand-queries.ts` + `app/actions/brand.ts` (Phase 14c — ขอบเขต tenant คือ
   `brand.ownerId = userId` ทุกฟังก์ชันรับ userId แล้วกรองเงื่อนไขนี้ ไม่รับ brandId จากผู้ใช้) — ที่อื่นห้าม
   · `TrialClaim` ตั้งใจไม่ scoped (กันใช้สิทธิ์ทดลองซ้ำข้ามร้าน) — และ**ไม่ถูกลบตอนลบร้าน** (ไม่มี FK) จึงเอาเลขพร้อมเพย์เดิมไปรับสิทธิ์ทดลองซ้ำไม่ได้
   · **(2026-09-30) ปิด/เปิด/ลบร้านอยู่ที่ `lib/store-lifecycle.ts` ที่เดียว** — `status = CLOSED` = เจ้าของปิดเอง (เข้าไม่ได้เหมือน SUSPENDED แต่เปิดกลับเองได้ที่ `/no-store`) ·
     ลบถาวรได้เฉพาะร้านที่ไม่เคยใช้งาน (`getStoreUsage()`: บิล/ออร์เดอร์/สต็อก/เอกสารคลัง/การจอง/สมาชิก/ค่าใช้งาน RENEWAL-UPGRADE ที่ไม่ VOID) —
     **แถว `StoreSubscription` TRIAL ถูกลบไปกับร้าน = ข้อยกเว้นเดียวของกติกาข้อ 9 (เจ้าของระบบอนุมัติ 2026-09-30)** · action ใน `app/actions/store-lifecycle.ts`
     รับ storeId จากฟอร์มแล้วตรวจ OWNER ผ่าน `loadStoreContext()` (ร้านที่ปิดแล้วเข้า `requireStore()` ไม่ได้) · ร้าน CLOSED ไม่ถูกเลือกเป็นร้านที่ทำงานอยู่ และพนักงานมองไม่เห็นใน memberships ·
     ฝั่งลูกค้า/คำเชิญเช็ค `status !== "ACTIVE"` (ไม่ใช่ `=== "SUSPENDED"`) — เพิ่มทางเข้าของลูกค้าใหม่ต้องเช็คแบบนี้
   · **(Phase 14c) ตรรกะ "ผู้ใช้เข้าร้านไหนได้ในบทบาทอะไร" อยู่ที่ `lib/store-context.ts` (`loadStoreContext()`) ที่เดียว**
   — `lib/session.ts` และ mock ของเทส (`__tests__/helpers/session-mock.ts`) เรียกตัวเดียวกัน ห้ามลอกตรรกะไปเขียนซ้ำ
   · เจ้าของ `Brand` = OWNER ของทุก `Store` ใต้แบรนด์โดยอัตโนมัติแม้ไม่มีแถว `StoreMember` (`viaBrand`) ·
   `switchActiveStore` ก็ใช้ `loadStoreContext()` ตรวจ ไม่ใช่ `StoreMember` ตรง ๆ
   · **(Phase 14b) action ที่ "ขายใหม่" ต้องผ่าน `requireSellingStore()`** (หรือ `guardAction(..., { selling: true })` สำหรับ POS)
   ไม่ใช่ `requireStore()` — แพ็กเกจหมดอายุ = อ่านได้ ขายไม่ได้ (`STORE_EXPIRED`) · ที่ใช้อยู่: `createSale`, `openTableSession`
   ทั้งสองทาง, `submitOrder`, `createStaffTableOrder`/`createTakeawaySale` (Phase 17), `checkInBooking` (Phase 20b —
   จองไว้ได้ แต่เช็กอินคือการเปิดบิลใหม่) · ห้ามใส่กับปิดบิล/void/รายงาน
6. **ข้อความที่ผู้ใช้เห็นเป็นภาษาไทยทั้งหมด** รวมถึงข้อความ validation และ error
7. **(Phase 6+, MJD Mobile Order) เปลี่ยน `MobileOrderItem.status` ต้องเป็น conditional update**
   (`updateMany` + `where: { status: 'AWAITING_KITCHEN' }`) เหมือนกติกากันขายเกินสต็อกในข้อ 4 — ป้องกัน race
   ระหว่างพนักงานกดยกเลิกรายการกับครัวกด "เริ่มทำ" พร้อมกัน ห้ามใช้ read-then-write ธรรมดา
9. **(Phase 14b) `StoreSubscription` และ `SubscriptionPlan` เป็น ledger append-only** เหมือน `StockTransaction` —
   · **(Phase 14c) ใบจ่ายรวม `SubscriptionBatch`**: แถว `StoreSubscription` ที่มี `batchId` ยืนยัน/ยกเลิก**ทั้งใบเท่านั้น**
   (`confirmSubscriptionBatch`/`voidSubscriptionBatch`/`cancelBrandBatch`) — `confirmSubscription`/`voidSubscription`/
   `cancelPendingRequest` ปฏิเสธแถวที่มี `batchId` · เลขอ้างอิงธนาคารอยู่ที่หัวใบ (`SubscriptionBatch.paymentReference` unique)
   แถวลูกเป็น null โดยตั้งใจ · ยืนยัน = `updateMany where status: PENDING` ที่หัวใบ + นับแถวลูกที่ปิดได้ต้องเท่ากับจำนวนแถว
   ไม่งั้น throw → rollback ทั้งใบ (มีเทส concurrent) · ใบที่ PAID แล้วถอย**รายสาขา**ผ่าน `voidSubscription` ตามปกติ
   ถอยรายการ PAID = สร้างแถว VOID ชดเชย (ตัวเลขติดลบ, `reversesId`) ไม่แก้แถวเดิม · แก้ราคาแพ็กเกจ = version ใหม่
   (`supersededById`) ห้าม UPDATE · `Store.planTier/tableLimit/planExpiresAt` เป็นค่า denormalized ที่**ต้องอัปเดตใน
   ทรานแซคชันเดียวกับแถว PAID เสมอ** · ยืนยันจ่ายด้วย `updateMany where status: PENDING` และเพดานโต๊ะนับใต้
   `pg_advisory_xact_lock(720_002, hashtext(storeId))` (`lib/table-limit.ts`) — ทั้งคู่มีเทส concurrent
10. **(Phase 15a) วิธีรับเงินจากลูกค้าเป็น "ของร้าน"** — อ่านจาก `Store.paymentMode` + `StorePaymentConfig` ผ่าน
   `getStorePaymentProfile(storeId)` ใน `lib/payment-methods.ts` **เท่านั้น** (`qrAvailable` = โชว์ปุ่ม QR ได้ไหม ·
   `autoSettle` = ธนาคารปิดบิลให้เอง) · ห้ามเช็ค `isScbConfigured()`/เลขพร้อมเพย์ตรง ๆ ในหน้าใด · `buildPromptPayPayload()`
   ต้องได้เลขผู้รับเป็นพารามิเตอร์เสมอ ไม่มี default จาก env — ก่อน 15a ทุกร้านออก QR ของร้าน `default` (ลูกค้าร้านอื่น
   จ่ายเข้าบัญชีผิดร้าน) · โหมด `SCB_BILLER` ตั้งได้เฉพาะผู้ดูแลแพลตฟอร์ม (`setStorePaymentMode`) จนกว่า 15c จะย้าย credential
   เป็นต่อร้าน · `PROMPTPAY_SLIP` (15b) เลือกได้เมื่อตั้ง `SLIP_PROVIDER` — ตรวจสลิปผ่าน `verifySlipAndSettle()` ใน `lib/slip-settle.ts`
   **ด่าน 4 ชั้นห้ามข้าม** (ผู้รับ = บัญชีร้านแบบปิดบางหลัก · ยอด ≥ บิล · `Sale.paymentReference = "SLIP:<transRef>"` unique · ไม่เก่ากว่า
   `SLIP_MAX_AGE_MINUTES`) · ไม่ผ่าน = ไม่ปิดบิล แจ้งพนักงานผ่าน Notification · ลูกค้าอ่าน QR สลิปในเบราว์เซอร์ (`jsqr`) ส่งเฉพาะ payload
   ไม่อัปโหลดรูป · adapter EasySlip/SlipOK ยังไม่เคยทดสอบกับ key จริง
   · **(Phase 15c) SCB ต่อร้าน**: `lib/payment-provider/scb.ts` **รับ `ScbCredentials` ทุกฟังก์ชัน ไม่มี default จาก env** ·
   `getStoreScb(storeId)` ใน `lib/scb-store.ts` เป็นจุดเดียวที่ตัดสินว่าเรียกธนาคารในนามใคร (ของร้านที่ `scbVerifiedAt` แล้ว →
   env ของแพลตฟอร์ม → null) · credential ในฐานเข้ารหัสด้วย `lib/secret-box.ts` ห้าม log/คืนออกไปเป็นข้อความธรรมดา ·
   webhook ต่อร้าน `/api/payments/webhook/scb/store/[token]` **บังคับ intent ต้องเป็นของร้านเจ้าของ token** (ตัวจัดการร่วม
   `lib/scb-webhook.ts` กับปลายทางเดิม `/scb/[secret]` ที่ยังใช้คู่กัน) · **ห้ามเปิดโหมด SCB ด้วย credential ของร้านก่อนผ่าน
   "ทดสอบการเชื่อมต่อ" 1 บาท** — sandbox ไม่ยิง callback จึงยืนยันได้เฉพาะ production
11. **(Phase 16) หน้า/action ของ MJD Mobile Order อยู่ใต้ matrix สิทธิ์แล้ว** — resource `MO_TABLES` (ผังโต๊ะ/รายละเอียด/ปิดบิล ·
   ADD เปิด/รวมโต๊ะ · EDIT ปิดบิล/ยืนยันชำระ/เสิร์ฟด้วยมือ · DELETE ยกเลิกโต๊ะ/รายการ), `MO_KITCHEN` (EDIT = เริ่มทำ/เสร็จ/เสิร์ฟ),
   `MO_NOTIFICATIONS` (EDIT = รับทราบ), `MO_MENU`, `MO_SETUP` (จัดการโต๊ะ + QR) · action ใช้ `requireStoreAccess([res, act], …)`
   จาก `lib/permissions.ts` แทน `requireStore()` (คืน `StoreContext` เดิม · หลายคู่ = ผ่านคู่ใดคู่หนึ่ง เช่น กดเสิร์ฟได้ทั้งจาก KDS
   และหน้าโต๊ะ) · หน้าใช้ `requirePageAccess("MO_X")` · `PermissionDenied` ย้ายไป `lib/store-errors.ts` และ `storeErrorMessage()`
   รู้จักแล้ว จึงไม่ต้องแก้ catch เดิม · ตั้งค่าร้าน (`/mobile-order/settings`) ยังเป็น OWNER-only ไม่ใช่ resource ·
   **preset ที่ 4 "พนักงานเสิร์ฟ"** (MO เต็ม ยกเว้นเมนู/โต๊ะ+QR ดูอย่างเดียว · ไม่เห็นคลัง/POS) — migration backfill ผูกให้ STAFF
   ที่ `roleId = null` ทุกคนตอน deploy เพราะเดิมคนกลุ่มนี้เข้าได้แค่หน้า Mobile Order อยู่แล้ว (สิทธิ์เท่าเดิมพอดี) · บทบาทเดิมทุกตัว
   ได้ MO เต็ม ยกเว้น "แคชเชียร์" ได้ระดับพนักงานเสิร์ฟ+ · ⚠️ `ALTER TYPE … ADD VALUE` ต้องแยกไฟล์ migration จากที่ใช้ค่าใหม่
   (PostgreSQL ห้ามใช้ในทรานแซคชันเดียวกัน) · ⚠️ `full` เป็น reserved word ใน SQL — เคยทำ migration พังแล้ว `migrate resolve --applied`
   ทับไปทั้งที่ยังไม่ได้รัน ต้องดูผลจริงก่อน resolve เสมอ (ตรงกับกับดักใน CLAUDE.md)
   · **ปุ่มใน UI ซ่อนตามสิทธิ์ด้วย** (§4): client component รับ `allowed?: AllowedActions` / `can*` จาก `lib/types.ts` (ค่าเริ่มต้น `FULL_ACCESS`)
   หน้าเป็นคนส่ง `granted[RESOURCE]` จาก `requirePageAccess()` — เพิ่มปุ่มใหม่ต้องครอบด้วย `allowed.includes(...)` ให้ตรงกับ action ที่ guard
13. **(2026-09-30) โมดูลต่อร้าน — resource ไหนอยู่โมดูลไหนกำหนดที่ `lib/modules.ts` ที่เดียว** (`RESOURCE_MODULE` เป็น Record ครบทุก ResourceKey
   · เพิ่ม resource ใหม่ TypeScript บังคับให้ประกาศ · `null` = แกนหลักขายอาหาร/QR ปิดไม่ได้) · ผู้ดูแลแพลตฟอร์มปิดโมดูลรายร้านที่ `/admin/stores/[id]`
   (`setStoreModules` · เก็บเป็น `Store.disabledModules` = รายการที่**ปิด** ว่าง = ครบ) · ด่านมี 2 จุดห้ามข้าม: `permissionsFromContext()` ตัด resource ของโมดูลที่ปิด
   **แม้เป็น OWNER** (เมนู/หน้า/action/ปุ่มหายเองทั้งหมด) และ `getStoreSettings()` คืน `spaEnabled`/`crmEnabled` = ค่าร้าน **และ** โมดูล ·
   ของที่ไม่ใช่ resource เช็ค `hasModule()` เอง: `buildProductLines` (ขายสินค้าจากจอขาย) · `registerMember` · ป้ายสินค้าใกล้หมด · รายงานสต็อก 2 หน้า + CSV · แดชบอร์ด ·
   **ปิดโมดูลห้ามแตะข้อมูล** — `updateStoreSettings` ไม่ทับสวิตช์ของโมดูลที่ปิด · `updateRole` คงสิทธิ์ของ resource ในโมดูลที่ปิด (แถวถูกซ่อนจาก `/roles`)
12. **Realtime = SSE ผ่าน `lib/realtime.ts`** (2026-09-16 — แทน Socket.IO ที่ต้องมี custom server) — action/เส้นทางปิดบิลที่แตะข้อมูลของ
   Mobile Order ต้องเรียก `publishStoreEvent(storeId, topic)` หลังเขียน DB สำเร็จ (ผ่าน helper `revalidateXPages(storeId)` ของแต่ละไฟล์ action
   หรือ `closeSessionWithPayment`) · **event ห้ามพกข้อมูล** แค่ topic ให้ client refresh/fetch ผ่านด่านสิทธิ์ตามปกติ · client ใช้
   `useRealtime()` และ**ต้องคง polling สำรอง**ไว้เสมอ (bus อยู่ในโปรเซสเดียว — สลับสี blue/green อาจทำ event หล่นช่วงสั้น ๆ) ·
   stream ต้องส่ง heartbeat ≤ 25 วิ และ header `X-Accel-Buffering: no` ไม่งั้น nginx buffer/ตัด connection
8. **(Phase 6+) บิลจาก MJD Mobile Order ต้องออกเป็น `Sale` ปกติเสมอ** (`channel = MOBILE_ORDER` +
   `tableSessionId`) ห้ามสร้างตารางบิลแยก เพื่อให้ Dashboard/Reports/`/pos/history`/`CashierClosing` ใช้ query
   เดิมได้ครบโดยไม่ต้องเขียน logic ซ้ำ
   · **(Phase 17c) บิลอาหารกลับบ้านใช้ `channel = TAKEAWAY` และ `tableSessionId = null`** — แยกจาก `MOBILE_ORDER`
   ที่ต้องมี session เสมอ · ออกจาก `createTakeawaySale` ทางเดียว (บิล + `MobileOrder(TAKEAWAY)` ในทรานแซคชันเดียว)
   ไม่คิดค่าบริการและไม่แตะสต็อก เพราะเมนูอาหารไม่มีสต็อกในระบบ
14. **(Phase 22) ผู้ช่วย AI หลังบ้าน อ่านอย่างเดียว และเปิดเผยไม่เกินที่ผู้ถามเห็นบนหน้าจอ** — เรียกข้อมูลผ่าน tool ใน `lib/ai/` เท่านั้น ·
   `storeId`/ผู้ใช้มาจาก session ห้ามเป็นพารามิเตอร์ของ tool · เพิ่ม tool/ส่วนข้อมูลใหม่ต้องตรวจสิทธิ์รายส่วนแบบ `lib/ai/daily-summary.ts`
   และเพิ่มเทสใน `ai-assistant.test.ts` · ห้ามเพิ่ม tool ที่เขียนข้อมูลหรือรัน SQL อิสระ · ห้ามส่งอีเมล เบอร์โทร ref1 สลิป credential ให้ LLM ·
   **ฝั่งลูกค้าห้ามมีทางเข้า** · เปิดรายร้านด้วย `Store.aiEnabled` (ผู้ดูแลแพลตฟอร์ม) + env `GEMINI_API_KEY`/`GROQ_API_KEY` (ไม่มี = ปิด) ·
   ส่วนต่างปิดยอดของคนอื่นต้องมี `CLOSING_VARIANCE:VIEW` (แคชเชียร์ห้ามเห็นของกัน)

## คำสั่งที่ใช้บ่อย

script เหล่านี้ต้องตั้งใน `package.json` ตั้งแต่ Phase 1 (ยังไม่มีจนกว่าจะสร้างโปรเจกต์)

| คำสั่ง | ทำอะไร |
|---|---|
| `pnpm lint` | ESLint (flat config; Next.js 16 ไม่มี `next lint` แล้ว) |
| `npx tsc --noEmit` | typecheck (ถ้าฟ้อง `LayoutProps`/`PageProps` ไม่รู้จัก ให้รัน `npx next typegen` ก่อน) |
| `pnpm db:seed` | seed ข้อมูลตัวอย่าง SKU-1001…SKU-1007 + บิลขายตัวอย่าง 8 บิล (ต้องมีผู้ใช้ในระบบก่อน) |
| `pnpm db:create-user "อีเมล" "รหัสผ่าน" "ชื่อ" [--store slug] [--role OWNER|STAFF]` | สร้างบัญชีพนักงานจากบรรทัดคำสั่ง (ข้ามการยืนยันอีเมล) — ปกติให้ผู้ใช้สมัครเองผ่าน `/register` เมื่อตั้ง `SIGNUP_OPEN=true` (Phase 14a) |
| `pnpm db:set-platform-admin "อีเมล" [--off]` | ตั้ง/ถอดผู้ดูแลแพลตฟอร์ม (`User.isPlatformAdmin`) — เห็นเมนู "แพลตฟอร์ม" + `/admin/stores` · ไม่มี UI ตั้งโดยตั้งใจ |
| `pnpm db:generate` | generate Prisma Client (ต้อง **รีสตาร์ต dev server** หลังรันเสมอ) |

## การทดสอบ

`pnpm test` รัน Vitest 4 — integration test ยิงลง PostgreSQL จริง (ฐาน **`posmobileorderdb_test`**
แยกจาก dev) · `pnpm test:watch` โหมด watch · `pnpm test:unit` / `pnpm test:integration` รันแยกกลุ่ม

Server Action ทดสอบได้โดย mock `next/cache` + `@/lib/session` แล้ว `await import()` action ตัวจริง
(`'use server'` เป็นแค่ string literal เมื่อรันใน vitest) — แม่แบบของไฟล์อื่นคือ
**`__tests__/integration/stock-out.test.ts`**

โครงไฟล์เทส (โฟลเดอร์ **`__tests__/`** ไม่ใช่ `tests/`):

```
__tests__/
├── setup.ts · stubs/server-only.ts · helpers/{db,form}.ts
├── unit/         — mock Prisma ด้วย vitest-mock-extended ไม่แตะ DB
├── integration/  — ยิง posmobileorderdb_test จริง
└── components/   — @testing-library/react (ใส่ docblock `// @vitest-environment jsdom` บรรทัดแรก)
```

- ต้อง alias `server-only` เป็นโมดูลว่างใน `vitest.config.mts` — Action ที่ดึง `lib/queries.ts` จะได้
  import ได้เลย **ไม่ต้อง `vi.mock('server-only')` รายไฟล์**
- **Vitest 4 ตัด `environmentMatchGlobs` ออกแล้ว** — ตั้ง `environment: "node"` เป็นค่าเริ่มต้น
  แล้วใช้ docblock `// @vitest-environment jsdom` ในไฟล์เทส component แทน
- `fileParallelism: false` เพราะ integration test ใช้ฐานเดียวกันแล้ว `TRUNCATE` ชนกัน
- `Sale.cashierId` เป็น FK ไปตาราง `user` — เทสต้อง `upsert` ผู้ใช้ทดสอบก่อนขาย
- ฐานทดสอบยังไม่มีหรือยังไม่ migrate → `pnpm db:test:migrate` (อ่าน `DATABASE_URL` จาก `.env.test`)
  ต้องสร้างฐานก่อนด้วย:
  ```bash
  docker exec posmobileorder-postgres psql -U posmobileorderuser -d postgres \
    -c "CREATE DATABASE posmobileorderdb_test;"
  ```
- `__tests__/helpers/db.ts` มี `assertTestDatabase()` ที่ throw ถ้าชื่อฐานไม่ลงท้าย `_test` —
  กันเทส `TRUNCATE` ฐาน dev ทิ้ง **ห้ามถอดออก**
- กติกาที่แตะ **สต็อกและเงิน** ต้องมีเทสครอบทุกข้อ (โดยเฉพาะ concurrent ตามกติกาข้อ 4 และข้อ 7)

## โครงสร้างโปรเจกต์ (เป้าหมายที่ต้องสร้าง)

components/icons.tsx — re-export ไอคอนจาก lucide-react ทั้งชุด เพิ่ม/เปลี่ยนที่นี่ที่เดียว
                       (หน้าอื่นห้าม import จาก lucide-react ตรง ๆ)
components/ui/ — shadcn/ui อย่าแก้มือ ใช้ `pnpm dlx shadcn@latest add <ชื่อ>`
app/globals.css — design system ทั้งหมด (tokens + component classes)
lib/queries.ts — ฟังก์ชันอ่านข้อมูลทั้งหมด (`import 'server-only'`)
proxy.ts — guard ชั้นแรก (Next.js 16 เปลี่ยนชื่อจาก middleware → proxy)
mobile-order.html — ต้นฉบับดีไซน์ 24 อาร์ตบอร์ด (ลูกค้า / พนักงาน-POS / ครัว / ผังระบบ) **มีอยู่จริงแล้ว**
Docs/spec.md — สัญญาอ้างอิงหลัก **มีอยู่จริงแล้ว**
app/(staff)/(public)/ — (2026-10-02) `/welcome` landing เปิดได้โดยไม่ล็อกอิน · คนนอกเข้า `/` ถูกเด้งมา `/welcome`
                       · **`/guide` คู่มือต้องล็อกอินก่อน (2026-10-05 เจ้าของสั่ง)** — ลิงก์มีแค่ sidebar + เมนูผู้ใช้ ห้ามใส่ในหน้าสาธารณะ/หน้าล็อกอิน (เทสล็อกไว้)
                       เนื้อหาที่ `lib/guide-content.ts` · ภาพ `public/guide-img/*.webp` (ถ่ายจากระบบจริง)
                       **ห้ามโชว์ราคาแพ็กเกจในหน้าสาธารณะ** (เจ้าของสั่ง · เทส `public-pages.test.tsx` ล็อกไว้) ·
                       ฟีเจอร์ใหม่ที่ผู้ใช้เห็นควรเติมหัวข้อ/ภาพในคู่มือด้วย

## Design system

**ใช้ class ที่มีอยู่ก่อนเขียน Tailwind utility เอง** — รวม design token ทั้งหมดไว้ที่ `app/globals.css` ที่เดียว

ชุด class ด้านล่างเป็นมาตรฐานที่ยกมาจาก StockApp เดิม ให้สร้างขึ้นใน `app/globals.css` ตั้งแต่ Phase 1
(ถ้ามีไฟล์ `Design/tokens.css` ต้นฉบับ ให้พอร์ตมาแบบ 1:1):

- โครงหน้า: `.app-shell` `.sidebar` `.topbar` `.content` `.page-head` `.breadcrumb` `.row`
- กล่อง: `.card-ui` (ชื่อนี้ ไม่ใช่ `.card` เพราะเลี่ยงชนกับ shadcn) `.card-pad` `.stat-tile` `.panel-head` `.datatable-wrap`
- ฟอร์ม: `.field` `.field-grid` `.input` `.select` `.field-hint.error` `.checkbox-row`
- ปุ่ม: `.btn` + `.btn-primary|ghost|subtle|gold|danger|danger-solid` + `.btn-sm|lg|icon|block`
- สถานะ: `.chip.chip-success|warning|danger|neutral|info|teal` (ต้องมี `<span className="dot" />` ข้างใน)
- ตัวอักษร: `.t-h1` `.t-h2` `.t-h3` `.t-body` `.t-small` `.t-caption` `.t-eyebrow` · ตัวเลขใส่ `.num` ให้เรียงหลักตรงกัน
- แจ้งเตือน: `.alert-banner.danger|info|warning`

> ตอนพอร์ตเข้ามา ให้เปลี่ยน variant ที่ตั้งชื่อตามสี (`.chip-teal`, `.btn-gold`) เป็นชื่อเชิงความหมาย
> (`.chip-brand`, `.btn-accent`) และให้ map ไป `var(--brand)` — มิฉะนั้นพอใช้ในธีม `customer` จะได้สี teal
> โผล่กลางหน้าสีส้ม (ดูกติกาข้อ 2 ใต้หัวข้อธีม)

### ธีม: แยก token 2 ชุดตาม route group

โปรเจกต์นี้มี **2 พื้นผิว (surface) ที่ธีมคนละชุดกัน** — ตัดสินใจแล้วว่า**แยก token 2 ชุด** ไม่ยุบเป็นธีมเดียว:

| | ฝั่งพนักงาน/หลังบ้าน | ฝั่งลูกค้า |
|---|---|---|
| Route group | `app/(staff)/…` → `/pos/*`, `/products`, `/mobile-order/*`, KDS | `app/(customer)/…` → `/order/[qrToken]/*` |
| `data-theme` | `staff` | `customer` |
| สีแบรนด์ | teal `#01787B` | ส้ม `#E8571F` บนพื้นครีม `#FBF8F5` |
| ฟอนต์ | Inter + Anuphan (ไทย) + JetBrains Mono | Prompt (หัวเรื่อง) + Sarabun (เนื้อความ) |
| ต้นฉบับดีไซน์ | `Design/` เดิมของ StockApp | `mobile-order.html` (13 อาร์ตบอร์ดฝั่งลูกค้า) |
| ร้านเปลี่ยนสีเองได้ | ❌ | ✅ ผ่าน `StoreSettings.themeColor` (F21) |

**กติกาที่ต้องทำตาม:**

1. **`(staff)` และ `(customer)` เป็น root layout แยกกัน** (ไม่มี `app/layout.tsx` กลาง) — แต่ละกลุ่ม render
   `<html lang="th">`/`<body data-theme="…">` ของตัวเอง และโหลด**เฉพาะฟอนต์ของธีมตัวเอง** ไม่ให้หน้าลูกค้า
   ต้องดาวน์โหลดฟอนต์ฝั่งพนักงานทิ้งเปล่า ๆ (หน้าลูกค้าเปิดบนเน็ตมือถือ ทุก KB มีผล)
2. **ชื่อ token ต้องเป็น semantic ไม่ใช่ชื่อสี** — ใช้ `var(--brand)`, `var(--brand-ink)`, `var(--surface)`,
   `var(--ink)`, `var(--line)` · **ห้ามอ้าง `var(--teal-600)` ตรง ๆ ใน component class** เพราะ class ชุดเดียวกัน
   (`.btn`, `.card-ui`, `.chip`, …) ต้องใช้ได้ทั้งสองธีมโดยไม่แก้โค้ด
3. **`app/globals.css` เก็บทั้งสองชุดในไฟล์เดียว** — token เชิงโครงสร้าง (spacing, radius, shadow, สเกลฟอนต์)
   อยู่ใน `:root` ใช้ร่วมกัน · **เฉพาะสีกับ font-family เท่านั้นที่แยก** ใต้ `[data-theme="staff"]` และ
   `[data-theme="customer"]`
4. **สีของร้าน override ตอน runtime**: `(customer)/layout.tsx` อ่าน `StoreSettings.themeColor` แล้วเซ็ต
   `style={{ '--brand': themeColor }}` บน `<body>` — inline style ชนะ selector `[data-theme]` เสมอ
   จึงไม่ต้อง generate CSS ใหม่ต่อร้าน
5. ห้ามใส่ hex ดิบในโค้ด (ข้อยกเว้นเดียวคือเทมเพลตอีเมล ดู
   [§ระบบอีเมล](#-ระบบอีเมล-ข้อกำหนด--ทำใน-phase-5))

> ⚠️ **กับดัก**: root layout แยกกันแปลว่า**ไม่มี state/provider ที่แชร์ข้ามสองกลุ่มได้** และการนำทางข้ามกลุ่ม
> จะเป็น full page load ไม่ใช่ client-side navigation — ยอมรับได้เพราะลูกค้ากับพนักงานไม่เคยสลับหน้ากันอยู่แล้ว
> แต่ **component ที่ใช้ร่วมกันต้องไม่ผูกกับ provider ของกลุ่มใดกลุ่มหนึ่ง**

## Pattern ที่ใช้ทั้งโปรเจกต์

**Server Action** — คืน `ActionResult` เสมอ ไม่ throw ให้ผู้ใช้เห็น:

```ts
export async function doThing(formData: FormData): Promise<ActionResult> {
  try {
    await requireUser()
  } catch {
    return { ok: false, error: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' }
  }

  const parsed = schema.safeParse({ /* … */ })
  if (!parsed.success) {
    return { ok: false, error: firstIssueMessage(parsed.error), fieldErrors: zodToFieldErrors(parsed.error) }
  }

  // … เขียน DB …
  revalidatePath('/…')
  return { ok: true, message: 'บันทึกเรียบร้อยแล้ว' }
}
```

**ฝั่ง client** — `const result = await action(formData)` → เช็ค `result.ok` → `toast.success/error(...)` →
`router.refresh()` และเก็บ `result.fieldErrors` ลง state เพื่อแสดงใต้ช่องกรอก

**Decimal** — Prisma คืนค่าเป็น object แปลงด้วย `toNumber()` จาก `lib/format.ts` ก่อนส่งเข้า Client Component เสมอ
ตอนเขียนลง DB ส่งเป็น string ผ่าน `value.toFixed(2)`

## กับดักที่ต้องระวัง

ข้อที่มี 🔥 คือ **เจอจริงในโปรเจกต์นี้แล้ว** ที่เหลือยกมาจากโปรเจกต์ StockApp เดิม — จะเจอแน่ถ้าไม่ระวัง

- **หลัง `prisma generate` ต้องรีสตาร์ต dev server** ไม่งั้น Turbopack ใช้ module graph เก่า แล้วการเขียน DB
  "สำเร็จ" (HTTP 200) โดยไม่มีแถวถูกบันทึกจริง
- **Better Auth 1.7 มีฟิลด์ `account.issuer`** (`String`, required, unique ร่วมกับ `accountId`) ที่ `@better-auth/cli generate`
  รุ่นเก่ายัง generate ไม่ครบ — ถ้าเพิ่ม plugin แล้ว schema เพี้ยน ให้เทียบกับ
  `node_modules/.pnpm/@better-auth+core@*/node_modules/@better-auth/core/dist/db/get-tables.mjs` เป็นแหล่งจริง
- **`prisma migrate dev` ล้มเมื่อ non-interactive** ถ้ามี warning (เช่น เพิ่ม unique constraint) — ใช้ทางเลี่ยงใน `/migration`
- 🔥 **เพิ่ม/แก้ `@@map` = Prisma สั่ง DROP ตารางทิ้ง ข้อมูลหายหมด** — Prisma **ไม่รู้จักการ rename**
  มันเห็นเป็น "ตารางเก่าหาย + ตารางใหม่โผล่" เลยสร้าง migration เป็น `DROP TABLE` + `CREATE TABLE`
  (ตอนเพิ่ม `@@map("product")` มันเตือนว่า *"about to drop the `Product` table, which is not empty (7 rows)"*)
  → **ห้ามปล่อยให้ Prisma generate migration เอง** ให้เขียน `migration.sql` เองเป็น `ALTER TABLE ... RENAME TO ...`
  แล้วอย่าลืม rename **index / primary key / foreign key / not-null constraint** ให้ครบด้วย มิฉะนั้นชื่อจะไม่ตรง
  กับที่ Prisma คาดหวังแล้วเกิด drift · ขั้นตอนที่ใช้ได้จริง:
  1. `mkdir prisma/migrations/<timestamp>_<name>/` แล้วเขียน `migration.sql` เอง
  2. รันด้วย `docker exec -i <container> psql -U <user> -d <db> -v ON_ERROR_STOP=1 --single-transaction < migration.sql`
  3. `prisma migrate resolve --applied <timestamp>_<name>`
  4. **ยืนยันเสมอ** ด้วย `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`
     ต้องได้ `No difference detected.`
  > ⚠️ **`prisma db execute --file ... --schema ...` เงียบ ๆ ไม่ทำงาน** — มันพ่นหน้า help ออกมาแทนแล้ว exit 0
  > ถ้าเผลอสั่ง `migrate resolve --applied` ต่อ จะได้สถานะพังคือ migration ถูกบันทึกว่า applied ทั้งที่ SQL
  > ยังไม่ได้รันเลย **ต้องเช็ค `\dt` ในฐานจริงทุกครั้งก่อน resolve**
- 🔥 **`$queryRaw` ไม่ผ่าน `@@map`** — ชื่อตารางใน raw SQL ต้องเป็น**ชื่อจริงในฐาน** (snake_case) ไม่ใช่ชื่อ model
  เช่น `FROM "product"` ไม่ใช่ `FROM "Product"` · อันตรายเพราะ SQL เป็น string → **`tsc` กับ `pnpm build` ผ่านฉลุย
  แต่พังตอน runtime** ทุกครั้งที่เปลี่ยน `@@map` ต้องไล่แก้ raw SQL ให้ครบด้วย:
  ```bash
  grep -rn '\$queryRaw\|\$executeRaw' --include='*.ts' . --exclude-dir=node_modules --exclude-dir=generated
  ```
  ปัจจุบันมี raw SQL อยู่ที่ `lib/queries.ts` (19 จุด — รวมรายงานพนักงานนวด Phase 20c 2 จุด + รายงานแยกประเภท/CSV 20e 5 จุด + รายงานสต็อก Phase 21c 4 จุด · วันแบบเวลาไทยใช้ `SALE_DAY_SQL`/`LEDGER_DAY_SQL` เพราะ `createdAt` เป็น timestamp ไม่มี TZ),
  `lib/stock-docs.ts` (4 จุด — advisory lock เลขเอกสาร namespace 720_005 ต่อร้าน+ประเภท · `nextDocNumber()` · `SELECT … FOR UPDATE` แถวสินค้าของใบปรับ, Phase 21 · `lockReceipt()` `SELECT … FOR UPDATE` หัวใบรับ, 21d), `app/actions/products.ts` (1 จุด — `nextSku()`),
  `lib/sale-number.ts` (2 จุด — advisory lock ต่อร้าน + `nextSaleNumber()` ใช้ร่วมกันทั้ง POS/Mobile Order)
  `lib/table-limit.ts` (1 จุด — advisory lock เพดานโต๊ะ namespace 720_002, Phase 14b)
  `lib/table-session.ts` (1 จุด — `lockTableRow()` `SELECT … FOR UPDATE` แถว `restaurant_table` ก่อนคืนห้อง/เปิดบิลแยก, 2026-09-23)
  `lib/store-lifecycle.ts` (1 จุด — `SELECT … FOR UPDATE` แถว `store` ก่อนนับการใช้งานแล้วลบร้าน, 2026-09-30 · ใช้ `WHERE "id" = ${storeId}` เพราะตาราง store ไม่มีคอลัมน์ storeId)
  และ `lib/booking.ts` (2 จุด — advisory lock กันจองซ้อน namespace 720_003 ต่อพนักงาน / 720_004 ต่อห้อง, Phase 20b
  · **ลำดับการจับต้องคงที่เสมอ**: พนักงานก่อน แล้วค่อยห้อง ไม่งั้น deadlock)
  · ทุกจุดต้องมี `WHERE "storeId" = ${storeId}` (Phase 13)
- 🔥 **`DropdownMenuLabel` (base-ui `Menu.GroupLabel`) ต้องอยู่ใน `DropdownMenuGroup` เสมอ** — วางลอย ๆ แล้วเปิดเมนู = throw
  `MenuGroupContext is missing` **ทั้ง dev และ production** · เจอจริง 2026-09-23: เมนูผู้ใช้บน topbar เปิดไม่ได้ ผู้ใช้หาปุ่มออกจากระบบไม่เจอ
  (เทส `__tests__/components/topbar-signout.test.tsx` ล็อกไว้) · และ **Better Auth client ไม่ throw เมื่อเซิร์ฟเวอร์ตอบ error** คืน `{ error }` —
  ต้องเช็คเองทุกครั้ง แปลข้อความด้วย `authErrorMessage()` ใน `lib/auth-errors.ts` (ห้ามเดาจาก status: 403 ไม่ได้แปลว่ายังไม่ยืนยันอีเมลเสมอ)
- 🔥 **rate limit ล็อกอินของ Better Auth (3 ครั้ง/10 วิ ต่อ IP) อ่าน IP จาก `X-Forwarded-For`** — nginx ใช้ `$proxy_add_x_forwarded_for`
  ถ้าผู้ใช้/proxy ส่ง header มาเองค่าจะมีหลายตัว ค่าเริ่มต้นอ่านไม่ออกแล้วโยนทุกคนลง "ถังรวม" ถังเดียวทั้งระบบ (ทดสอบจริงบน production)
  → `lib/auth.ts` ตั้ง `advanced.ipAddress.trustedProxies` ให้ไล่จากขวาสุด (ค่าที่ nginx เติม ปลอมไม่ได้) ห้ามถอด
- **Client Component ที่ใช้ `useSearchParams()` ต้องมี `<Suspense>` ครอบ** ถ้าหน้านั้นถูก prerender แบบ static
  (หน้า auth ทั้งหมดเข้าข่าย) ไม่งั้น `pnpm build` จะพัง
- **Next.js 16** `params`/`searchParams`/`cookies()`/`headers()` เป็น Promise ต้อง `await` ทุกครั้ง
- **รหัสผ่าน PostgreSQL ห้ามมี `/` `:` `@` `#` `?`** — `docker-compose.prod.yml` เสียบ `POSTGRES_PASSWORD`
  ลง connection string ตรง ๆ รหัสผ่าน base64 ที่มี `/` ทำให้ `@prisma/adapter-pg` ฟ้อง `Invalid URL`
  แล้วแอป **ต่อ DB ไม่ได้ทั้งระบบ** (health 503, migration ไม่เคยรัน, DB ว่างไม่มีตาราง) —
  ใช้ base64url แทน: `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`
- **`NEXT_PUBLIC_*` ถูก inline ตอน `next build` เท่านั้น** — ตั้งใน compose ตอน runtime ไม่มีผลกับ bundle
  ฝั่งเบราว์เซอร์ ถ้า CI build โดยไม่ส่ง `--build-arg` ค่า default จะติดไปกับ image (เคยทำให้หน้าเว็บ
  production ยิง auth ไป `http://localhost:3000`) — กันด้วยการ**ไม่ตั้ง `baseURL` ใน `lib/auth-client.ts`**
  (ใช้ path สัมพัทธ์ `/api/auth`) และให้ CI ส่ง build-arg ให้ครบ
- 🔥 **เลขที่บิลแบบ max+1 เฉย ๆ ชนกันจริงตอนขายพร้อมกัน** — ทดสอบยิง checkout 8 บิลพร้อมกันแล้วผ่านแค่ 5
  (อีก 3 ตายที่ unique `saleNumber` จนหมด retry) · ทางแก้ที่ใช้จริงคือจับ `pg_advisory_xact_lock` ก่อนอ่าน max
  ใน `nextSaleNumber()` ของ `app/actions/sales.ts` — lock ปล่อยเองตอน commit จึงได้เลขเรียงต่อเนื่องไม่มีช่องว่าง
- 🔥 **Prisma deserialize คอลัมน์ชนิด `void` ไม่ได้** — `SELECT pg_advisory_xact_lock(...)` ตรง ๆ พังด้วย
  `UnsupportedNativeDataType` ต้อง cast เป็น text: `SELECT pg_advisory_xact_lock(${key}::bigint)::text`
- 🔥 **บัญชี credential ของ Better Auth ใช้ `accountId = user.id` และ `issuer = local:credential`**
  (ไม่ใช่อีเมล) — insert ตาราง `account` เองด้วยอีเมลจะสร้างได้แต่ล็อกอินไม่ผ่าน ตอบ `INVALID_EMAIL_OR_PASSWORD`
  เงียบ ๆ · สร้างบัญชีด้วย `pnpm db:create-user` ที่เรียก `internalAdapter` ของ Better Auth เท่านั้น
- 🔥 **`docker compose --profile X pull` ดึงเฉพาะ service ที่อยู่ใน profile ที่เปิดไว้เท่านั้น** —
  พอแยกแอปเป็น `app-blue`/`app-green` ใต้ profile ของตัวเอง คำสั่งเดิม `--profile tools pull`
  เลยได้แค่ `db` กับ `migrate` ส่วน image ของแอปไม่เคยถูกดึง · ผลคือ deploy "สำเร็จ" ทุกขั้น
  migration ขึ้นครบ health ตอบ 200 แต่แอปรัน **โค้ดเก่าทับ schema ใหม่** → 500 ทุกหน้าที่แตะฐาน
  และ 404 ทุก route ใหม่ · `/api/health` แค่ ping ฐานจึงรอดด่านนี้ไปได้ **ต้องล็อกอินเข้าไปกดจริง
  ถึงจะเจอ** · แก้แล้วสองชั้น: CI ระบุ profile ครบทุกตัว และ `switch-deploy.sh` ดึง image
  ของสีเป้าหมายเองก่อนสตาร์ตเสมอ (step 0/6)
- **image `:latest-migrate` ต้อง build จาก stage `migrator` เท่านั้น** — stage `deps` ไม่มี `prisma/`
  ทำให้ `prisma migrate deploy` ฟ้อง "Could not find Prisma Schema" แล้ว deploy "สำเร็จ" ทั้งที่ DB ไม่มีตาราง
- 🔥 **หน้าที่ prerender ไว้ถูกแคชข้ามรอบ deploy จนผู้ใช้เปิดเว็บไม่ขึ้น** — ค่าเริ่มต้นของ Next.js
  ส่งหน้า static มาพร้อม `Cache-Control: s-maxage=31536000` (สั่ง shared cache ของ ISP/CDN เก็บไว้ 1 ปี)
  แต่ทุกครั้งที่ build ใหม่ Next.js **เปลี่ยนชื่อไฟล์ chunk ทั้งชุด** และของเก่าหายไปพร้อมคอนเทนเนอร์เดิม
  เบราว์เซอร์ที่ยังถือ HTML เก่าจึงไปขอ chunk ที่ 404 ไปแล้ว → **หน้าขาว ทั้งที่เซิร์ฟเวอร์ปกติทุกอย่าง**
  (nginx/คอนเทนเนอร์ healthy, `/api/health` 200, ใบรับรอง TLS ไม่หมดอายุ) · อาการเด่นคือ
  **incognito เข้าได้ แต่โปรไฟล์ปกติเข้าไม่ได้** — เจอจริง 2026-09-08 หลัง deploy ก่อนหน้า 18 ชม.
  → กันไว้แล้วด้วย `headers()` ใน `next.config.ts` ที่บังคับ `no-cache, must-revalidate`
  ให้ทุก response **ยกเว้น `/_next/` และ `/api/`** · ห้ามถอดออก และถ้าจะเพิ่มกฎ `headers()` ใหม่
  ต้องกัน 2 กลุ่มนี้ไว้เสมอ — `/_next/static/` มี hash ในชื่อไฟล์จึงแคชยาวได้ปลอดภัย ส่วน
  route handler ใต้ `/api/` ตั้ง Cache-Control เองตามความหมายของแต่ละเส้นทาง
  (`/api/health` ตั้ง `no-store` ไม่ให้ตัวตรวจสุขภาพอ่านผลเก่า — ทับแล้วพังเงียบ)
- 🔥 **`sites-enabled/` ของ nginx include ทุกไฟล์โดยไม่สนนามสกุล** — วางไฟล์ `.bak` ไว้ในนั้น
  = ได้ vhost ตัวที่สองของโดเมนเดียวกัน nginx ขึ้น warning `conflicting server name` แล้วเลือกใช้
  ไฟล์แรกตามลำดับตัวอักษร · อันตรายเพราะไฟล์สำรองนั้น `proxy_pass` ชี้พอร์ตตายตัวของสี blue
  ไม่ผ่าน `upstream pos_app` ที่ `switch-deploy.sh` เขียนทับ วันไหนมันถูกเลือกใช้ traffic จะวิ่งไป
  พอร์ตที่ไม่มีคอนเทนเนอร์รัน → **502 ทั้งเว็บ** · แก้แล้วที่ `ops/setup-zero-downtime.sh`
  ให้เก็บไฟล์สำรองไว้ที่ `/etc/nginx/posmobileorder-backups/` แทน พร้อมขั้นเก็บกวาดของเก่า
- 🔥 **SCB ไม่ยิง payment confirmation มาเลย 2 วันเต็ม โดยไม่มีสัญญาณผิดพลาดใด ๆ ให้จับ**
  เจอจริง 2026-09-08 และ 2026-09-09: ลูกค้าจ่ายผ่าน QR สำเร็จ ยืนยันกับธนาคารด้วย `inquiry` ได้ครบทุกรายการ
  แต่ **บิลไม่ปิดสักใบ** · หลังใส่ log ครอบทุกด่านของ route แล้วดู `docker logs` ย้อนหลัง 23 ชั่วโมง
  พบว่ามีคำขอเข้า `/api/payments/webhook/scb/[secret]` แค่ 4 ครั้ง และเป็น `curl` ที่เรายิงทดสอบเองทั้งหมด
  (`userAgent: curl/8.21.0`) — **ธนาคารไม่เคยยิงมาแม้แต่ครั้งเดียว** · ตรวจแล้วว่าไม่ใช่ปัญหาฝั่งเรา:
  route ยิงถึงจากอินเทอร์เน็ตได้ (ตอบ 401 ไม่ใช่ 502/404), `SCB_WEBHOOK_SECRET` ตั้งครบ 64 ตัว, TLS 1.2 ผ่าน
  → สาเหตุอยู่ฝั่งการลงทะเบียนที่พอร์ทัล SCB ซึ่ง**เราตรวจจากในโค้ดไม่ได้เลย**: ปลายทางถูกผูกเป็นคู่
  (Biller ID, ref3 prefix) ตั้งไม่ตรงกับ `SCB_REF3_PREFIX` ที่แอปส่ง = เงียบสนิท · sandbox ก็ไม่ส่งให้
  · และถ้าลงทะเบียนเป็น `http://` จะโดน nginx ตอบ 301 ซึ่งธนาคารไม่ตาม redirect
  → **จบแล้วด้วยการติดต่อ SCB ให้แก้ปลายทางในพอร์ทัล** (2026-09-09 เย็น) — พอแก้เสร็จ callback
  เข้ามาทันทีและปิดบิลได้ใน 514 มิลลิวินาที (`INV-000008`) · payload ผ่าน schema ตั้งแต่ครั้งแรก
  ไม่ต้องแก้ `scbPaymentConfirmationSchema` เลย
  · **วิธีแยกว่าเป็นธนาคารจริงหรือ curl ทดสอบของเรา** ดูที่ log บรรทัด "มีคำขอเข้ามา":
  ธนาคารส่ง `userAgent: "-"` และ `contentLength` ~570 (payload เต็มมี `payerName`/`payerAccountNumber`)
  ส่วน curl ของเราจะเป็น `curl/8.x` และไม่กี่สิบไบต์
  · ⚠️ **ระหว่างนั้นเคยทำเส้นทางโพล (ให้แอปถาม `inquireBillPayment` เองแล้วปิดบิล) ขึ้น production
  ไปแล้วและใช้งานได้จริง แต่ถอดออกตามการตัดสินใจของเจ้าของระบบ** ว่าเงินเข้าต้องยืนยันด้วย callback
  ของธนาคารเท่านั้น (commit ที่ถอดออกอธิบายเหตุผลไว้) — **แปลว่าถ้าอาการนี้กลับมา ระบบจะไม่ปิดบิล
  ให้เองอีกเลย ต้องให้พนักงานปิดมือทุกใบ** · ถ้าจะรื้อกลับมา โค้ดเดิมอยู่ใน git history และ
  `verifyAndSettleIntent()` ยังรับงานส่วนนั้นได้เลย แต่ต้องคุยกับเจ้าของระบบก่อน
  · ตาข่ายรองรับที่มีตอนนี้คือ **การเตือนพนักงานเมื่อออก QR เกิน 5 นาทีแล้วยังไม่มี callback**
  (`listPaymentsAwaitingCallback()` ใน `lib/queries.ts` · เดิม 3 นาที ขยับเป็น 5 เมื่อ 2026-09-10
  เพราะลูกค้าใช้เวลาเปิดแอปธนาคารเกิน 3 นาทีได้ตามปกติจนเตือนหลอก) — คำนวณสด ไม่ใช่แถวใน
  `Notification` จึงหายเองเมื่อ callback มาถึงหรือพนักงานปิดบิล และ **แค่เตือน ไม่ปิดบิลและไม่ยิงถามธนาคาร**
  · สิ่งแรกที่ต้องดูเสมอเวลาบิลไม่ปิดคือ `docker logs <app> | grep scb-webhook` — ตอบให้ได้ก่อนว่า
  "ธนาคารยิงมาถึงไหม" แล้วค่อยไล่ด่านถัดไป

## สถานะการพัฒนา

**✅ ปิดครบแล้ว: Phase 1–4, 2.5, 6–10 และ 12** — checkbox ใน `Docs/spec.md` ติ๊กครบทุก Phase เหล่านี้

ของที่ใช้งานได้จริงตอนนี้:
- Auth ครบวงจร: สมัคร / เข้าสู่ระบบ / ลืมรหัสผ่าน / ตั้งรหัสผ่านใหม่ / เปลี่ยนรหัสผ่าน + `proxy.ts` กันทุกหน้า
- คลังสินค้า: CRUD สินค้า (SKU auto-gen), รับเข้า, เบิกจ่าย (กันเบิกเกินแบบ concurrent), Dashboard,
  แจ้งเตือนใกล้หมด + badge, รายงาน 30 วัน, ผู้ใช้งาน, ตั้งค่าโปรไฟล์
- **MJD Mobile Order**: ผังโต๊ะ `/mobile-order/tables` (เปิด/รวม/ยกเลิกโต๊ะ + เวลาเปิดโต๊ะคำนวณสด),
  `/mobile-order/notifications`, `/mobile-order/kitchen` (KDS 3 คอลัมน์), `/mobile-order/qr-codes`,
  `/mobile-order/tables/[tableId]` (ยกเลิกรายการได้เฉพาะที่ครัวยังไม่เริ่มทำ),
  `/mobile-order/tables/[tableId]/billing` (ปิดบิล + ค่าบริการ + ใบเสร็จพิมพ์ได้),
  `/mobile-order/settings` (ชื่อร้าน/โลโก้/ปก/สีธีม/ค่าบริการ/เมนูแนะนำ/สลับ KDS/เปิด-ปิดระบบสมาชิก)
  และฝั่งลูกค้า
  `/order/[qrToken]/*` (เมนู → ปรับแต่ง → ตะกร้า → ยืนยัน → ติดตามสถานะ → เรียกพนักงาน/เช็กบิล →
  ชำระเงินพร้อมเพย์/บัตร → ปิดบิลอัตโนมัติ)
- **ทิกเก็ตครัวแบบ PDF**: `/tickets/[orderId]` (เปิด `?auto=1` เด้งกล่องพิมพ์ให้เลย แล้วเลือกเครื่องพิมพ์
  เป็น “Microsoft Print to PDF” / “Save as PDF”) · ปุ่มอยู่บน KDS และหน้ารายละเอียดโต๊ะ ·
  ไดรเวอร์ ESC/POS เดิมที่ `lib/kitchen-printer.ts` ยังใช้ได้ทันทีที่ตั้ง `KITCHEN_PRINTER_HOST`
- **สมาชิกสะสมแต้ม**: ฟอร์มสมัครด้วยเบอร์โทรบนหน้า `pay/success` (เฉพาะร้านที่เปิด `crmEnabled`)
  1 แต้ม/25 บาท (`lib/points.ts`) · ให้แต้มครั้งเดียวต่อบิลด้วย unique `MemberPointTransaction.saleId`
- **ชำระเงิน MJD Mobile Order — ✅ ต่อ SCB จริงแล้วและใช้งานได้ (พิสูจน์ด้วยเงินจริง 2026-09-09)**:
  ลูกค้าสแกน QR ที่ธนาคารออกให้ → จ่าย → SCB ยิง payment confirmation กลับมา → บิลปิดเอง
  วัดจริงได้ **514 มิลลิวินาที** ตั้งแต่ callback มาถึงจนบิลปิด (`INV-000008`) · ตัวเชื่อมอยู่ที่
  `lib/payment-provider/scb.ts` · ปลายทาง callback คือ `/api/payments/webhook/scb/[secret]`
  (env `SCB_WEBHOOK_SECRET`) · ด่านตรวจ 3 ชั้นรวมไว้ที่ `verifyAndSettleIntent()` ใน
  `lib/payment-reconcile.ts` แล้วปิดบิลผ่าน `lib/close-session.ts` ตัวเดียวกับที่พนักงานกดยืนยันใช้
  · idempotent ด้วย `Sale.paymentReference` ที่ unique
  · ⚠️ **callback เป็นทางเดียวที่ปิดบิลอัตโนมัติได้** (ตัดสินใจ 2026-09-09) — เคยมีเส้นทางโพล
  ถามธนาคารเองที่ปิดบิลได้โดยไม่ต้องรอ callback แล้วถอดออก **ยอมรับความเสี่ยงว่า callback หาย
  เมื่อไหร่ = บิลค้างทุกใบ ต้องปิดมือ** (ดูกับดักหัวข้อก่อนหน้า) · `/api/order/[qrToken]/payment`
  จึงรายงานสถานะอย่างเดียว ห้ามยิงหาธนาคาร — มีเทสล็อกไว้ที่
  `__tests__/integration/payment-status-readonly.test.ts`
  · ตาข่ายรองรับคือ **เตือนพนักงานเมื่อออก QR เกิน 5 นาทีแล้วยังไม่มี callback** โผล่บนหน้า
  `/mobile-order/notifications` พร้อม `ref1` ไว้ค้นในแอปธนาคาร และรวมอยู่ใน badge ของ sidebar
  ด้วย (`getPendingNotificationCount()`) · เป็นค่าคำนวณสด ไม่ใช่แถวในตาราง `Notification`
  จึงหายเองเมื่อเงื่อนไขหมดไป ไม่ต้องมีใครกดรับทราบ
  · คู่กันคือป้าย **"ลูกค้าชำระเงินแล้วเรียบร้อยเมื่อเวลา…"** (`listCustomerPaidBills()`) —
  จำเป็นเพราะปิดบิลแล้วโต๊ะกลับเป็นว่างในทรานแซคชันเดียวกัน พนักงานจึงเห็นแค่โต๊ะหายไปเฉย ๆ ·
  คำนวณสดเช่นกัน หายเองใน 30 นาที
  · ⚠️ **ต้องขึ้นทั้งบิลที่ระบบปิดเองและบิลที่พนักงานกดปิด** โดยบอกให้ชัดว่าใครปิด
  (`Sale.cashierId = SYSTEM_USER_ID` → `autoClosed`) — เคยกรองเฉพาะบิลที่ระบบปิดเองด้วยเหตุผลว่า
  "คนกดรู้อยู่แล้ว" แล้วเจ้าของระบบเจอจริง 2026-09-10 ว่าเคสลูกค้าจ่ายหลัง QR หมดอายุมักจบด้วย
  พนักงานกดปิดเอง (เห็นเตือน "รอธนาคารยืนยัน" → เช็กแอปธนาคาร → กดปิด) จอเลยไม่ขึ้นอะไรเลย
  ทั้งที่ลูกค้าจ่ายแล้ว · คนที่กดปิดกับคนที่เฝ้าจอมักเป็นคนละคน
  · ⚠️ **แถบทั้งสองอยู่ใน `components/payment-alerts.tsx` และต้องเรนเดอร์ "ในกรอบของโต๊ะนั้น"
  เสมอ** (การ์ดโต๊ะบนผังโต๊ะ / การ์ดแจ้งเตือนของโต๊ะเดียวกัน) — เคยแยกเป็น section ของตัวเองแล้ว
  เจ้าของระบบบอกว่างงหนักกว่าเดิม เพราะต้องเอาเลขโต๊ะในกรอบใหม่ไปไล่จับคู่กับการ์ดโต๊ะอีกที ·
  ข้อยกเว้นเดียวคือใบรอธนาคารยืนยันของโต๊ะที่ไม่มีการ์ดแจ้งเตือนให้เกาะ ยังต้องมีการ์ดสำรองให้
  ไม่งั้น badge ของ sidebar จะนับเลขที่ไม่มีที่มาให้ดู
  · `POST /api/payments/webhook` (env `PAYMENT_WEBHOOK_SECRET`) เป็นปลายทางกลางของ provider อื่น
  ยังอยู่และยังไม่ได้ต่อกับใคร · `lib/promptpay.ts` (env `PROMPTPAY_ID`) เป็น fallback ให้ร้าน
  ที่รับพร้อมเพย์ส่วนตัวแล้วให้พนักงานกดยืนยันเอง (เลือกด้วย `isScbConfigured()`)
- **POS หน้าร้าน**: หน้า `/pos` (ค้นหา/บาร์โค้ด + ตะกร้า + ส่วนลด + ชำระเงิน CASH/TRANSFER/QR + ใบเสร็จพิมพ์ได้),
  `/pos/history` (กรองวันที่/สถานะ + void พร้อมเหตุผล), `/pos/closing` (ปิดยอดได้หลายรอบต่อวัน/คน + ส่วนต่างรายช่องทาง · 2026-09-29),
  `/categories` (หมวดหมู่เป็น master data — `Product.categoryId` เป็น FK แล้ว ไม่ใช่ข้อความอิสระ)
- ฐานข้อมูล: `posmobileorderdb` บน container `posmobileorder-postgres` (PostgreSQL 18, port **5437**)
  seed ไว้ 7 รายการ SKU-1001…SKU-1007 + บิลตัวอย่าง 8 บิล

**✅ Phase 13 multi-tenant ขึ้น production แล้ว (2026-09-15, PR #1)** — `Store`/`StoreMember` · `storeId` ทุก entity ราก ·
`requireStore()`/`requireOwner()` · `forStore()` extension · ตัวสลับร้านใน topbar · `/users` = พนักงานในร้าน ·
เทส isolation ครอบทุก query/action · ร้านเดิมกลายเป็น `store_default` (slug `default`) admin เป็น OWNER

**✅ Phase 14a Onboarding ขึ้น production แล้ว (2026-09-15, PR #2)**: สมัครเองได้เมื่อ
`SIGNUP_OPEN=true` → `/onboarding` สร้างร้าน (Store + Settings + บทบาท + OWNER + โต๊ะ/QR ตัวอย่าง 4 + เมนูตัวอย่าง 3
ในทรานแซคชันเดียว) → เชิญพนักงานทางอีเมล (`StoreInvite` เก็บแค่ SHA-256 ของ token · ลิงก์ `/invite/[token]` public ·
ตอบรับได้ทั้ง token และจากรายการคำเชิญค้างบน `/no-store`) → `/admin/stores` ระงับ/ปลดระงับร้าน (ผู้ดูแลแพลตฟอร์ม)
· `SIGNUP_OPEN=true` ตั้งบน VPS แล้ว · admin เป็น `isPlatformAdmin` แล้ว

**✅ Phase 14b Subscription ขึ้น production แล้ว (2026-09-15, PR #3)**: ค่าใช้งานคิดเป็นวัน
ตาม tier โต๊ะ (S/M/L/XL = 12/30/60/120 โต๊ะ · 10/20/35/60 บาท/วัน · แพ็กเกจ 7/15/30/90/180/365 วัน ราคาสุทธิตั้งตรง ๆ) ·
ทดลอง 7 วันครั้งเดียวต่อเลขพร้อมเพย์ (`TrialClaim` เก็บ hash) · ต่ออายุ stack ต่อท้าย · อัปเกรดกลางทางจ่ายส่วนต่าง ·
หมดอายุ = อ่านได้ ขายไม่ได้ (`requireSellingStore`) · เพดานโต๊ะใต้ advisory lock · `/billing` (OWNER) · `/admin/stores/[id]`
ledger + ยืนยัน/ถอย/เติมวัน/ตั้งเพดาน · `/admin/plans` version ประวัติเรต · เตือน 7/3/1 วัน (แบนเนอร์ + อีเมลผ่าน cron route)
· **ร้านเดิมทุกร้านตอน migrate ถูก backfill เป็น FREE ถึง 2099 / 120 โต๊ะ** (ledger แถว `SUB-LEGACYxxxx`) · ร้านใหม่เริ่มที่
"ยังไม่มีแพ็กเกจ" ต้องรับสิทธิ์ทดลอง/จ่ายก่อนขาย · **ตอน deploy**: ตั้ง `PLATFORM_PROMPTPAY_ID`/`CRON_SECRET` ใน `.env` บน VPS
+ รัน `bash ops/install-cron.sh` ใหม่ + ซ้อม migration บนสำเนาก่อน (แตะ `store`/`store_settings` ที่มีข้อมูล)
· `CRON_SECRET` ตั้งแล้ว cron ทำงานแล้ว · `PLATFORM_PROMPTPAY_ID` **ยังเว้นว่างโดยตั้งใจ** (เจ้าของสั่ง hold รอเลขจริง —
หน้า `/billing` และ `/brand/billing` สร้างคำขอได้แต่ไม่มี QR จนกว่าจะเติมค่าแล้ว recreate คอนเทนเนอร์)

**✅ Phase 14c Brand ขึ้น production แล้ว (2026-09-16, PR #4)**: `Brand` (1 บัญชี = 1 แบรนด์ ·
`Store.brandId?` · เจ้าของแบรนด์ = OWNER ทุกสาขาอัตโนมัติผ่าน `lib/store-context.ts`) · `/brand` สร้าง/เปลี่ยนชื่อแบรนด์
ดึงร้านที่ตัวเองเป็นเจ้าของเข้า (ย้ายระหว่างแบรนด์ยังไม่ทำ) · คัดลอกเมนูข้ามสาขา (`lib/menu-copy.ts` — สำเนาอิสระ
MenuItem + Modifier ข้ามชื่อซ้ำ ไม่ติด featured · ใช้ทั้งบน `/brand` และตอนสร้างสาขาใหม่ที่ `/onboarding?brand=1`) ·
`/brand/reports` ยอด 30 วันรายสาขาเทียบกัน (วน query เดิมของ `lib/queries.ts` ต่อ storeId ไม่มี query ข้ามร้านใหม่) ·
`/brand/billing` ใบจ่ายรวม `SubscriptionBatch` (`BAT-XXXXXX`) → ผู้ดูแลยืนยันทั้งใบที่ `/admin/batches/[id]` ·
ตัวสลับร้านจัดกลุ่มตามแบรนด์ (`<optgroup>`) · migration `add_brand_and_subscription_batch` additive ล้วน ไม่มี backfill
(ร้านเดิมทุกร้าน `brandId = NULL`) · เทส `__tests__/integration/brand.test.ts` 21 เทส (รวม concurrent ยืนยันใบ)
· **deploy จริง 2026-09-16**: backup `posmobileorderdb-20260916-113807.dump` → ซ้อมบนสำเนาในเครื่อง → merge → CI run 35056401544
migrate deploy ผ่าน + สลับ green → blue · ยืนยันโค้ดใหม่ในคอนเทนเนอร์ด้วย `ls .next/server/app/(staff)/(app)/brand` แล้ว
(ไม่ใช่แค่ `/api/health`) · ⚠️ **SSH เข้า VPS จาก Claude Code ถูก auto mode ปฏิเสธ** (จัดเป็น production access) — ขั้น backup/ตรวจ
ในคอนเทนเนอร์ต้องให้เจ้าของระบบรันเองผ่าน `! ssh posmobileorder …` (ใช้คำสั่งที่**ไม่มี single quote** ไม่งั้น bash ของ `!` ฟ้อง EOF)

**✅ Phase 15a ขึ้น production แล้ว (2026-09-16, PR #6 · CI run 35062832243 · backup `posmobileorderdb-20260916-131403.dump` · ตรวจแล้ว `default` = `SCB_BILLER`, `store_payment_config` 0 แถวตามคาด)**: `Store.paymentMode` +
`StorePaymentConfig` (ย้าย `promptPayId` มาจาก `StoreSettings` — migration backfill แล้ว DROP) · `getStorePaymentProfile()`
แทน `isQrPaymentAvailable()`/env `PROMPTPAY_ID` · การ์ด "การรับเงินจากลูกค้า" ใน `/mobile-order/settings` (OWNER) ·
ผู้ดูแลตั้งโหมด SCB ที่ `/admin/stores/[id]` · migration ตั้ง `default` = `SCB_BILLER` ร้านอื่น = `PROMPTPAY_DIRECT` ·
ซ้อมบนสำเนา production แล้ว diff สะอาด · **15b (ตรวจสลิป) / 15c (SCB ต่อร้าน) รอเจ้าของระบบเลือก provider/credential**

**✅ Phase 16 RBAC เต็ม ขึ้น production แล้ว (2026-09-16, PR #8 · CI run 35067809235 · backup `posmobileorderdb-20260916-141727.dump` · migration 2 ไฟล์ applied)**: resource `MO_*` 5 ตัว
ครอบทุกหน้า/action ของ Mobile Order · preset "พนักงานเสิร์ฟ" · 2 migrations (เพิ่ม enum / backfill สิทธิ์ + ผูก STAFF ที่ไม่มีบทบาท) ·
ซ้อมบนสำเนา production แล้ว diff สะอาด · ไม่มี env ใหม่ · **ซ่อนปุ่มรายสิทธิ์ใน UI ตามมาทีหลังใน PR #14** (ตอน deploy Phase 16 ยังไม่ซ่อน)

**✅ Phase 15b ตรวจสลิปอัตโนมัติ ขึ้น production แล้ว (2026-09-16, PR #10 — โค้ดรออยู่แบบปิด ยังไม่ตั้ง `SLIP_PROVIDER` บน VPS)**: `lib/slip-provider/`
(mock/easyslip/slipok) · `lib/slip-settle.ts` ด่าน 4 ชั้น · `submitPaymentSlip` + `components/customer/slip-upload.tsx` (jsqr ฝั่งเบราว์เซอร์) ·
เจ้าของเลือกโหมด ก+ ได้เมื่อตั้ง `SLIP_PROVIDER` · ไม่มี migration ไม่มี env บังคับ — **ใช้จริงเมื่อได้ API key (EasySlip/SlipOK free tier)
แล้วทดสอบด้วยสลิปจริง 1 บาท** · dev ตั้ง `SLIP_PROVIDER=mock` ใน `.env` แล้ววาง payload `MOCK|…` ในช่องทดสอบใต้ QR

**✅ Phase 15c SCB ต่อร้าน ขึ้น production แล้ว (2026-09-16, PR #12 · backup `posmobileorderdb-20260916-173448.dump` · `PAYMENT_CONFIG_KEY` ตั้งบน VPS แล้ว · ร้าน default ยังใช้ env SCB_* ผ่าน fallback จนกว่าจะย้าย)**: `StorePaymentConfig.scb*`
เข้ารหัส (`lib/secret-box.ts` + env `PAYMENT_CONFIG_KEY`) · `scb.ts` รับ credential เป็นพารามิเตอร์ · `lib/scb-store.ts` เลือกของร้าน (verified)
→ env fallback · webhook ต่อร้าน `/scb/store/[token]` + ตัวจัดการร่วม `lib/scb-webhook.ts` · ฟอร์ม SCB ในตั้งค่าร้าน + ปุ่มทดสอบ 1 บาท ·
เทส 15 ใหม่ · migration additive ซ้อมแล้ว diff สะอาด · **ตอน deploy**: ตั้ง `PAYMENT_CONFIG_KEY` บน VPS ก่อน · ร้าน default ยังใช้ env
ตามเดิมจนกว่าจะย้าย credential เข้าฐานผ่านหน้าตั้งค่า + ทดสอบ 1 บาท + สลับ URL callback ในพอร์ทัล SCB

**✅ ซ่อนปุ่มตามสิทธิ์ใน UI ขึ้น production แล้ว (2026-09-16, PR #14 · CI run 35098646057 · ไม่มี migration ไม่มี env)**: ทุก client component
ของ F1–F9 และ Mobile Order รับ `allowed`/`can*` จาก `lib/types.ts` (ค่าเริ่มต้น `FULL_ACCESS`) แล้วหน้าเป็นคนส่ง `granted[RESOURCE]`
จาก `requirePageAccess()` — ปิด checklist §4 ข้อ "ปุ่มที่เกี่ยวข้องถูกซ่อน" · เทสใหม่ `__tests__/components/permission-buttons.test.tsx`
· ด่านจริงยังเป็น server เหมือนเดิม การซ่อนปุ่มเป็นชั้นเสริมเท่านั้น (ดูกติกาข้อ 11)

**✅ Realtime SSE ขึ้น production แล้ว (2026-09-16, PR #15 · CI run 35105353121 · ไม่มี migration ไม่มี env)**: `lib/realtime.ts` (event bus
ในโปรเซสต่อร้าน) + `GET /api/events` (พนักงาน) + `GET /api/order/[qrToken]/events` (ลูกค้า ยึด qrToken เห็นเฉพาะ orders/payments/tables) ·
`components/use-realtime.ts` (EventSource + debounce 300 ms + ข้ามตอนแท็บซ่อน) · `auto-refresh.tsx` เป็น SSE-first แล้ว **polling ยังอยู่เป็น
ทางสำรอง** (ชะลอเป็น 60 วิเมื่อต่อ SSE ได้) · action ทุกตัวของ Mobile Order + `closeSessionWithPayment` publish event หลังเขียน DB สำเร็จ ·
เทสใหม่ `realtime.test.ts` (3) + `realtime-routes.test.ts` (4) · ทั้งชุด 522 เทสผ่าน · ดูกติกาข้อ 12

**✅ Phase 17 ขึ้น production แล้ว (2026-09-17, PR #16 · CI run 35183575404 · backup `posmobileorderdb-20260917-114435.dump` · migration 5 ไฟล์ applied · ซ้อมบนสำเนา production แล้ว diff สะอาด · ตรวจในฐานจริงหลัง deploy: `_prisma_migrations` = 23 · `MO_POS` = {VIEW,ADD} ครบ 4 บทบาท · `/api/assets/<id>` ตอบ 404 จาก handler ไม่ใช่ 307 = ยืนยันว่าโค้ดใหม่รับ traffic จริง) — พนักงานกดขายอาหารเองได้ (มีโต๊ะ/กลับบ้าน) + รูปที่ร้านอัปโหลดเอง** (ทำเป็น 3 ก้อนใน PR เดียว: 17a รูปภาพ →
17b ขายผ่านโต๊ะ → 17c ขายกลับบ้าน · ตัดสินใจ 2026-09-17: จอขายใหม่ขายเมนูอาหารอย่างเดียวไม่ยุ่งกับสต็อก · ออร์เดอร์
กลับบ้านขึ้น KDS ด้วย · แบบมีโต๊ะสั่งก่อน–ปิดบิลทีหลังด้วยเส้นทางเดิม) — **17a**: `StoreAsset` เก็บไบต์รูปในฐาน
(blue/green ไม่มี volume ไฟล์บนดิสก์หายทุก deploy) · `lib/assets.ts` ตรวจชนิดจาก magic bytes **ไม่รับ SVG** เพดาน 300KB ·
`uploadStoreAsset`/`deleteStoreAsset` · `GET /api/assets/[id]` public + แคช immutable · `components/image-picker.tsx`
ย่อรูปด้วย canvas ก่อนส่ง ใช้ทั้งฟอร์มเมนูและโลโก้/ปกในตั้งค่าร้าน · รูปเก่าถูกลบในทรานแซคชันเดียวกับการบันทึก ·
เทส 14 ใหม่ · migration `20260917090000_add_store_asset` additive ล้วน · ไม่มี env ใหม่

**17b**: resource ใหม่ `MO_POS` (VIEW/ADD · migration 2 ไฟล์ — ADD VALUE แยกจาก backfill ตามข้อบังคับของ PostgreSQL ·
backfill ให้บทบาทที่มี `MO_TABLES` อยู่แล้ว) · หน้า `/mobile-order/pos` + `components/menu-pos.tsx` (กริดเมนูมีรูป · dialog
ตัวเลือกเสริม · ตะกร้า · เลือกโต๊ะ) · `createStaffTableOrder` ใน `app/actions/staff-order.ts` (`MO_POS:ADD` + `requireSellingStore()`
— **เพิ่มในรายการ action ที่ต้องผ่าน requireSellingStore ตามกติกาข้อ 5**) · **ตรรกะที่ใช้ร่วมห้ามลอก**: `lib/order-lines.ts`
(`buildOrderLines` — ตรวจ modifier + คิดราคา ใช้ทั้งลูกค้าและพนักงาน) และ `lib/table-session.ts` (`openOrReuseSession` — เปิด/หา
session ใช้ทั้งสแกน QR, ผังโต๊ะ, จอขาย) · ปิดบิลยังเป็นเส้นทางเดิมทั้งหมด · เทส `staff-table-order.test.ts` 9 เคส

**17c**: ขายอาหารกลับบ้าน — `Sale.channel = TAKEAWAY` (ไม่มี `tableSessionId` จึงแยกจาก `MOBILE_ORDER` ตามกติกาข้อ 8) ·
`MobileOrder.tableSessionId` เป็น optional แล้ว + `orderType`/`saleId`(unique)/`customerLabel` · `createTakeawaySale` ออกบิล+ออร์เดอร์ครัว
ในทรานแซคชันเดียว (เลขบิลใต้ advisory lock เดิม · เลขคิว "กลับบ้าน #n" ต่อวันต่อร้านคำนวณใต้ lock ตัวเดียวกัน · **ไม่คิดค่าบริการ
และไม่แตะสต็อก**) · `voidSale` ยกเลิกรายการในครัวของบิลกลับบ้านด้วย · **ป้ายทิกเก็ตประกอบที่ `lib/order-label.ts` ที่เดียว** —
KDS/ทิกเก็ต PDF/เครื่องพิมพ์ครัวต้องเห็นตรงกัน · migration 2 ไฟล์ (ADD VALUE แยก) · เทส `takeaway-sale.test.ts` 11 เคส (560 ทั้งชุด)
· **(2026-10-08) คำเรียกที่นั่ง "โต๊ะ"/"ห้อง" ต้องผ่าน `placeLabel(kind, code)` / `ticketHeading()` ใน `lib/order-label.ts` เสมอ** — ห้องนวด (`Table.kind = ROOM`)
ขึ้น "ห้อง" ตัดสินจาก**ตัวโต๊ะ ไม่ใช่ประเภทร้าน** (ร้านนวดมีทั้งห้องและโต๊ะอาหาร) · หน้า/ข้อความใหม่ที่โชว์รหัสโต๊ะห้ามเขียน "โต๊ะ" เอง ให้ query ส่ง `tableKind` มาด้วย ·
payload เครื่องพิมพ์ครัวรับ `heading` ที่ประกอบเสร็จแล้ว · ข้อความเรื่องรวมโต๊ะคงคำว่าโต๊ะ (ห้องรวมไม่ได้)

**✅ Phase 19 ปรับปรุงครัว + ปิดรอบ — ขึ้น production แล้ว 2026-09-22 (PR #24 · CI run 35708166462 · backup `posmobileorderdb-20260922-160047.dump` · migration `20260922090000_add_kitchen_station_and_kds_prefs` additive ล้วน applied · สลับ blue → green · ไม่มี env ใหม่)**:
**F24** วันที่ขายบนหัว `/pos` + `/mobile-order/pos` · `/pos/closing?date=YYYY-MM-DD` เลือกวันปิดรอบย้อนหลังได้ (ห้ามอนาคต — `parseBusinessDayKey` ใน `lib/day.ts`
· ยอดคำนวณจากวันที่เลือก · void ของวันนั้นถูกล็อกเองเพราะ `voidSale` เช็คตามวันของบิลอยู่แล้ว) · **F25** KDS มีปุ่มต่อบรรทัด (เริ่ม/เสร็จ/เสิร์ฟ/ยกเลิก
ผ่าน action รายรายการเดิม กติกาข้อ 7 · ยกเลิกใช้สิทธิ์ `MO_TABLES:DELETE` ตัวเดียวกับหน้าโต๊ะ) + รายการที่ยกเลิกขีดฆ่าบนการ์ด · **`KitchenStation`
ประเภทครัวต่อร้าน** (CRUD ใต้ตารางเมนู · `MenuItem.stationId?` SetNull · FK จากฟอร์มเช็คว่าเป็นของร้าน) · KDS แท็บ `?station=` · **จัดกลุ่มบรรทัดตาม
station ที่ `lib/ticket-lines.ts` ที่เดียว** (KDS/ทิกเก็ต PDF/ESC-POS ต้องตรงกัน — หลักเดียวกับ `order-label.ts`) · `OrderLine` พก station ตั้งแต่ตอนสั่ง ·
`menu-copy.ts` พา station ข้ามสาขา · **F26** `StoreSettings.kitchenAlertSound/kitchenAutoPrint` — KDS เทียบ orderId ใหม่หลัง refresh → toast เสมอ + เสียง Web Audio
(ต้องกด "เปิดเสียงเตือน" ครั้งแรกต่อเครื่อง — ข้อจำกัดเบราว์เซอร์ · `components/kitchen-alert.ts`) · พิมพ์อัตโนมัติผ่าน iframe ซ่อน `/tickets/[id]?auto=1&embed=1`
ทีละใบ (`components/auto-print.tsx` · **กล่องพิมพ์ยังเด้งให้กด 1 ครั้ง** เว้นแต่ Chrome `--kiosk-printing` · ร้านที่ตั้ง `KITCHEN_PRINTER_HOST` ไม่เข้าคิวนี้เพราะ
`printedAt` ไม่ null) · ลูกค้าไม่เห็น station (ตัดสินใจ 2026-09-22) · เทสใหม่ 27 + tenant-isolation +4 · **Phase 18 (`/explore`) ยกเลิกวันเดียวกัน**

**✅ Phase 20a ตัวเลือกร้านนวด — ขึ้น production แล้ว 2026-09-23 (PR #26 · CI run 35819853906 · backup `posmobileorderdb-20260923-114231.dump`) · migration 3 ไฟล์ `20260922120000_add_spa_resources` (ADD VALUE แยก) → `…120100_add_spa_option_and_therapist` (additive) → `…120200_backfill_spa_permissions` · ไม่มี env ใหม่ (ขึ้นพร้อม 20b ใน PR เดียว)**:
ตัดสินใจ "ใช้ร่วมกันได้กรณีร้านนวด" → **สวิตช์ `StoreSettings.spaEnabled` เปิดเพิ่มจากของเดิม ไม่ใช่โหมดสลับ** (ร้านนวดมีทั้งโปรแกรมนวดและอาหาร ทั้งห้องนวดและโต๊ะ) ·
`Therapist` ต่อร้าน (ไม่ผูกบัญชีล็อกอิน · ทักษะ = m:n กับ `KitchenStation` ซึ่งในร้านนวดคือ "ประเภทบริการ") · `MenuItem.itemType FOOD|SERVICE` + `durationMinutes` ·
`Table.kind TABLE|ROOM` + `stationId` (ประเภทห้อง) · `MobileOrderItem.therapistId` (SetNull) / `SaleItem.therapistId` (RESTRICT — snapshot ลงบิลไว้ทำรายงานต่อคน 20c) ·
resource `SPA_THERAPISTS` (หน้า `/spa/therapists`) + `SPA_BOOKINGS` (จองไว้ให้ 20b) backfill ตาม MO_MENU/MO_TABLES · **กติกาที่เพิ่ม**: บรรทัด SERVICE จากจอขายพนักงานต้องมีพนักงานนวด
(`buildOrderLines(…, { requireTherapistForService: true })` ปฏิเสธพนักงานของร้านอื่น/ปิดใช้งาน/ทักษะไม่ตรง · อาหารระบุพนักงานไม่ได้) · ลูกค้าสั่งผ่าน QR ได้โดยไม่มีพนักงาน แล้วพนักงาน
"มอบหมาย" ทีหลัง (`assignOrderItemTherapist`) · **SERVICE ไม่เข้า KDS/ทิกเก็ตครัว** (query กรอง `itemType: FOOD` · ESC-POS/PDF พิมพ์เฉพาะอาหาร) — สถานะเดินจากหน้าห้อง
`startServiceItem` (→COOKING ต้องมีพนักงาน) / `markItemServed` (ข้าม READY ได้แม้ร้านเปิด KDS) · ปิดบิล/รายงาน/ปิดรอบ เส้นทางเดิมทั้งหมด · onboarding ติ๊ก "ร้านนวด/สปา" ได้ตัวอย่างครบ ·
เทส `spa-therapist.test.ts` 10 + tenant-isolation +8 (623 ทั้งชุด)

**✅ Phase 20b กะ + จองล่วงหน้า + กระดานว่าง/ไม่ว่าง — ขึ้น production แล้ว 2026-09-23 (PR #26 · CI run 35819853906 · backup `posmobileorderdb-20260923-114231.dump`) · migration 1 ไฟล์ `20260923090000_add_therapist_shift_and_booking` additive ล้วน · ไม่มี env ใหม่)**:
ตัดสินใจ 2026-09-23: **กะเก็บรายวัน** (คัดลอกทั้งสัปดาห์ได้) · **พนักงานบังคับตั้งแต่ตอนจอง ห้องเลือกทีหลังตอนเช็กอินได้** ·
`TherapistShift` (unique therapistId+workDate · `isOff` = หยุด · **ไม่มีแถว = "ยังไม่ตั้งกะ" = จองคิว/เช็กอินไม่ได้** (เปลี่ยน 2026-09-24 · 20e)) · `Booking` + enum `BookingStatus`
(BOOKED→CHECKED_IN→IN_SERVICE→DONE / CANCELLED / NO_SHOW · `durationMinutes` เป็น snapshot) · `StoreSettings.bookingBufferMinutes` (default 10) ·
**ตรรกะว่าง/ไม่ว่างอยู่ที่ `lib/booking.ts` ที่เดียว ห้ามลอก** (`resolveBookingTarget` ตรวจ FK+ทักษะ+ประเภทห้อง · `assertWithinShift` · `assertSlotFree`
จับ advisory lock 720_003/720_004 ในทรานแซคชันเดียวกับการเขียน) · หน้า `/spa/bookings?date=` (ตารางรายวัน + ฟอร์ม + เช็กอิน) ·
`/spa/shifts?week=` (ตารางกะ + คัดลอกทั้งสัปดาห์ · สิทธิ์ `SPA_THERAPISTS`) · `/spa/board` (กระดานสด คำนวณสดล้วน) · SSE topic ใหม่ `bookings` ·
เช็กอิน = conditional update `status: BOOKED` **ก่อน** เปิด session/ออร์เดอร์ (กดพร้อมกันได้ใบเดียว) แล้วใช้ `openOrReuseSession`+`buildOrderLines` เดิม ·
สถานะคิวเดินตามงานจริง (`startServiceItem`→IN_SERVICE · `markItemServed`→DONE · ปิดบิลปิดคิวค้างเป็น DONE ในทรานแซคชันเดียวกัน) ·
เตือนคิวใกล้ถึงเวลา 15 นาทีในหน้าแจ้งเตือน + badge (คำนวณสด ไม่มีปุ่มรับทราบ) · เทส `booking.test.ts` 12 + `therapist-shift.test.ts` 4 +
tenant-isolation +6 query +6 action (651 ทั้งชุด)
· **20d (2026-09-23)** ปรับหน้าจอสปาหลังเจ้าของทดลองใช้: ชื่อหน้า "…/ร้านสปา" (`NavItem.spaLabel` · `lib/spa-title.ts`) · แท็บอาหาร/นวดสปา · โต๊ะ/ห้อง
(`components/segment-tabs.tsx`) · ช่องตั้ง "พักระหว่างคิวนวด" + ข้อความคิวชนบอกเวลาที่เริ่มได้ (`clashMessage()` ใน `lib/booking.ts`) · **ข้อ 7 แยกบิลต่อลูกค้า**: ห้องสปา (`Table.kind = ROOM`) มีได้หลาย session เปิดพร้อมกัน 1 ใบต่อลูกค้า (`TableSession.customerLabel`) —
**คืนห้องเป็นว่างต้องผ่าน `releaseTableIfIdle()` ใน `lib/table-session.ts` เท่านั้น** (ล็อกแถวห้องแล้วนับบิลที่ยังเปิด) ห้ามเขียน `status: EMPTY` ตรง ๆ ตอนปิด/ยกเลิก ·
เข้าบิลเฉพาะใบด้วย `openOrReuseSession({ sessionId })` / เปิดบิลแยกด้วย `{ newCustomer }` · หน้าออร์เดอร์/ปิดบิลรับ `?session=`
· **deploy จริง 2026-09-23**: backup `posmobileorderdb-20260923-114231.dump` → ซ้อม `migrate deploy` บนสำเนา production ในเครื่อง (25 → 29 migration · `migrate diff` = No difference detected)
→ merge PR #26 → CI run 35819853906 เขียวครบ 3 job · สลับ blue → **green** · ตรวจในฐานจริงแล้ว: `_prisma_migrations` = 29 · `SPA_THERAPISTS`/`SPA_BOOKINGS` ครบ 12/12 บทบาท ·
`booking`/`therapist_shift` 0 แถว · ทุกร้าน `spaEnabled = false`, `bookingBufferMinutes = 10` (ร้านอาหารเดิมไม่เห็นความเปลี่ยนแปลง) · ยืนยันโค้ดใหม่ในคอนเทนเนอร์ที่รับ traffic ด้วย
`docker exec posmobileorder-app-green ls .next/server/app/(staff)/(app)/spa` → board/bookings/shifts/therapists ครบ (ไม่ใช่แค่ `/api/health`)
· ⚠️ **กับดักใหม่ที่เจอจริง**: Prisma 7 ถอด `migrate diff --from-url` ออกแล้ว — ใส่ไปมันพ่นหน้า help แล้ว **exit 0 เหมือนผ่าน** ต้องใช้ `--from-config-datasource`
(ตั้ง `DATABASE_URL` ของฐานที่จะตรวจเป็น env นำหน้าคำสั่ง — `prisma7.config.ts` โหลด dotenv ซึ่งไม่ override env ที่ตั้งมาก่อน)
· **✅ 20c รายงานต่อพนักงานนวด — ขึ้น production แล้ว 2026-09-24 พร้อม 20e (PR #32 รวม #28 · CI run 35960037250 · ไม่มี migration/env)**: `getTherapistSalesReport`/`getTherapistHistory` ใน `lib/queries.ts` (raw SQL อ่าน `SaleItem.therapistId` ของบิล COMPLETED · กรอง storeId เอง) ·
`/spa/reports?from=&to=` (สิทธิ์ `SPA_THERAPISTS` หรือ `REPORTS`) + `/spa/therapists/[therapistId]` ประวัติรายคน · `resolveDayRange()` ใน `lib/day.ts` · เทส `therapist-report.test.ts` 6

**✅ 20e ปรับร้านสปารอบ 2 + แยกรายงานอาหาร/นวด — ขึ้น production แล้ว 2026-09-24 (PR #32 รวม #28 + #31 · CI run 35960037250 · backup `posmobileorderdb-20260924-121414.dump` · ซ้อมบนสำเนาแล้ว · `_prisma_migrations` = 31 · สลับ green → blue · ยืนยัน `sales-csv` ในคอนเทนเนอร์ blue)**:
**ไม่มีกะ = จองคิว/เช็กอินไม่ได้** (`assertWithinShift` · จอขาย/walk-in ไม่ต้องมีกะ · เทสที่จองคิวต้องปูกะด้วย `createFullDayShifts()`) · ตารางจองสีตามสถานะ + ขีดชั่วโมง/ครึ่ง ·
**ห้องรอเริ่มนวด** `listServicesAwaitingStart()` (แถบผังโต๊ะ + ปุ่มเริ่มนวดบนการ์ด + หน้าแจ้งเตือน + badge · คำนวณสด) · ห้องหลายบิล: `/billing` ต้องเลือกลูกค้า ·
ลูกค้าจ่ายเองผ่าน QR ห้องไม่ได้ (`hasMultipleOpenBills()` ใน `lib/table-session.ts` — ทางจ่ายเองของลูกค้าใหม่ ๆ ต้องเรียกตัวนี้ด้วย) ·
**`SaleItem.kind` (PRODUCT/FOOD/SERVICE) snapshot ไม่มี default — ทางออกบิลใหม่ต้องระบุเอง** (migration `20260924090000_add_sale_item_kind` เติมค่าบิลเก่า) ·
`/reports` ช่วงวัน + แยก 3 ประเภท + แถว "ค่าบริการ − ส่วนลด" (ท้ายบิลไม่กระจายเข้าประเภท) · `getSalesByKind` ตัวเดียวใช้ทั้ง `/reports` และ `/spa/reports` ·
CSV `GET /api/reports/sales-csv` (`lib/sales-csv.ts` · BOM + กันสูตร Excel) · สีกราฟ `--chart-1..3` ใน theme staff (ลำดับตายตัว อาหาร/นวด/สินค้า) · 704 เทสผ่าน

**✅ 20f — ขึ้น production แล้ว 2026-09-24 (PR #33 · CI run 35970803906 · ไม่มี migration/env) · PR #34 ตามมา: รายงานทุกหน้าเปิดมาที่วันนี้ (`resolveDayRange` ค่าเริ่มต้น `days = 1`)**: **ปิดบิลพร้อมเพย์ที่หน้าพนักงานต้องแสดง QR ก่อนเสมอ** (เดิมกดแล้วปิดบิลเลยไม่มี QR —
เจ้าของเจอหลัง 20e) · `prepareStaffPromptPay` ใน `app/actions/payments.ts` คิดยอดที่ server ตามโหมดร้าน: SCB = QR ธนาคารพก ref1 (`issuePaymentIntent` เดิม) แล้วบิลปิดเองจาก callback
(หน้าจอฟัง SSE + `getStaffBillStatus` อ่านอย่างเดียว **ห้ามยิงถามธนาคาร** ตามกติกา callback-only) · ร้านอื่น = QR พร้อมเพย์ของร้าน + พนักงานกดยืนยัน ·
`/spa/reports` ตัวกรอง ช่วงวัน/พนักงาน/ประเภทบริการ (`SpaReportFilter` + `spaFilterSql()` · ประเภทบริการอ่านจากเมนูปัจจุบัน ไม่ snapshot) · hover ตารางจองบอกเวลาสิ้นสุด/ว่างถึงกี่โมง · 712 เทสผ่าน

**✅ 20g ปิดยอดแยกตามช่องทาง — ขึ้น production แล้ว 2026-09-24 (PR #36 · CI run 35981268505 · backup `posmobileorderdb-20260924-162525.dump` · `_prisma_migrations` = 32 · migration `20260924150000_split_closing_payment_methods` · ไม่มี env)**:
`CashierClosing.totalPromptPay` แยกจาก `totalCard` + ยอดจริงที่กรอกไม่บังคับ `counted{Transfer,QR,PromptPay,Card}` (null = ไม่ได้ตรวจ · ส่วนต่างคำนวณตอนแสดง) ·
**วิธีชำระลงถังไหนตัดสินที่ `bucketByChannel()` ใน `lib/closing-channels.ts` ที่เดียว** (เพิ่ม `PaymentMethod` ใหม่ต้องเพิ่มช่องที่นี่ ไม่งั้นตกถังบัตร) ·
`getStoreDaySummary()` สรุปทั้งร้านรายวัน รวมบิลที่ธนาคารปิดเอง (`SYSTEM_USER_ID` ไม่มีรอบของตัวเอง) — ท้าย `/pos/closing` เฉพาะ `REPORTS:VIEW` · 717 เทสผ่าน

**✅ Phase 21 เอกสารคลัง + ขายสินค้าจากจอขายอาหาร + รายงานสต็อก — ขึ้น production แล้ว 2026-09-28 (PR #39 · CI run 36413160305 · backup `posmobileorderdb-20260928-174029.dump` ซ้อมบนสำเนาแล้ว · migration 2 ไฟล์ · `_prisma_migrations` = 34 · สลับไป green · ไม่มี env ใหม่ · หลัง deploy เจ้าของต้องเปิดหมวดที่จะขายใน `/categories` และติ๊ก `STOCK_ADJUST` ใน `/roles` เอง)**:
**21a** `StockDocument`/`StockDocumentLine` (ใบรับ GR- · ใบเบิก GI- มีชื่อผู้เบิก · ใบปรับ ADJ- กรอกยอดนับได้) · หน้า `/stock/[kind]` (receipts/issues/adjustments) รายการ/สร้าง/ดู+พิมพ์/ยกเลิก ·
resource ใหม่ `STOCK_ADJUST` **ไม่ backfill** (ร้านเดิมมีแค่ OWNER) · `STOCK_IN/OUT` ได้ DELETE = ยกเลิกเอกสาร · `/stock-in` `/stock-out` redirect · ลบ `stockIn`/`stockOut` เดิม ·
**21b** `Category.sellableAtPos` · จอขายอาหารแท็บ "สินค้า" (`buildProductLines` ใน `lib/order-lines.ts` ตรวจหมวดที่ server) · กลับบ้านตัดสต็อกใน tx บิล · เข้าโต๊ะตัดตอนส่ง
(`MobileOrderItem.productId` + CHECK เมนูหรือสินค้าอย่างใดอย่างหนึ่ง · SERVED ทันที ไม่เข้าครัว) · ยกเลิกรายการ/โต๊ะคืนสต็อก · `/pos` redirect ไปจอขายอาหาร ·
**21c** `/reports/stock-sales` (+ CSV) · `/reports/reorder` (สูตร `lib/reorder.ts`) · เทสใหม่ stock-docs 12 · pos-products 10 · stock-report 2 · reorder unit 4 · tenant-isolation +7 query/+5 action

**✅ 21d ใบรับแบบร่าง + รับได้หลายรอบ — ขึ้น production แล้ว 2026-09-29 (PR #41 · CI run 36524375769 · backup `posmobileorderdb-20260929-114642.dump` ซ้อมบนสำเนาแล้ว · `_prisma_migrations` = 36 · สลับไป green · ไม่มี env)**:
ใบรับบันทึกเป็นร่าง (ไม่แตะสต็อก) แก้ได้จนกว่าจะรับครบ แล้วกด "รับสินค้า" เป็นรอบ ๆ (`StockReceiptRound` · วันที่รับ + เลขใบส่งของต่อรอบ) · ของขาด = ยกเลิกยอดค้างรายบรรทัด/ปิดใบ · คืนยอดค้างได้ ·
**ตรรกะอยู่ที่ `lib/stock-docs.ts` ที่เดียว — ทุกคำสั่งที่แตะยอดรับ/ยกเลิก/จำนวนสั่งต้องผ่าน `lockReceipt()` ก่อน** · สถานะคำนวณที่ `receiptStatusOf()` ห้ามตั้งเอง ·
`StockDocumentLine.receivedQty` เป็นค่า denormalized (CHECK `received + cancelled ≤ quantity`) · ledger ผูก `receiptRoundId` + `documentId` · ใบรับเดิมถูก backfill เป็นรอบที่ 1 ·
ยังเรียก `createStockReceipt` แบบไม่ส่ง `mode` ได้ = รับครบทันที (ขั้นตอนเดิม) · เทส `stock-receipt-rounds.test.ts` 14

**✅ ปิดยอดหลายรอบต่อวัน — ขึ้น production แล้ว 2026-09-30 (PR #47 · CI run 36660547567 · พร้อม #45 โลโก้แบรนด์ + #46 ลิขสิทธิ์ · `_prisma_migrations` = 38 · สลับไป blue)**: `Sale.closingId` ผูกบิลกับรอบที่นับมัน ·
**ทางเดียวที่ตั้ง `closingId` คือ `closeCashierDay`** (สร้างรอบ → `updateMany where closingId null` → คำนวณยอดจากบิลที่ผูก ในทรานแซคชันเดียว) · void ล็อกรายบิล
(`where closingId: null`) · รอบ 2+ ต้องมีบิลใหม่ · query ที่ใช้: `getOpenSalesSummary` / `getDayClosings` (ชื่อเดิม `getTodaySalesSummary`/`getTodayClosing` ถูกลบ)

**✅ เปิดรอบปิดยอดใหม่ — ขึ้น production แล้ว 2026-09-30 (PR #48 · CI run 36670880627 · migration `20260930090000_closing_reopen` additive · `_prisma_migrations` = 39 · สลับไป green · เจ้าของลองหน้าจริงผ่านแล้ว)**: **ทางเดียวที่ถอด `closingId` คือ `reopenCashierClosing`**
(สิทธิ์ `POS_CLOSING:EDIT` ไม่ backfill · เหตุผลบังคับ · เฉพาะรอบล่าสุด · conditional update `where reopenedAt null`) · แถวรอบเดิมไม่ลบ — **ทุก query ที่รวมยอด/นับรอบต้องกรอง `reopenedAt: null`** ·
เลขรอบใหม่ = สูงสุด + 1 รวมรอบที่ถูกเปิด · ประวัติ `/pos/closing` มีแถวรวมรายวัน (ยอด/จำนวนบิล/ยกเลิก)

**✅ ปิดยอดแล้วรับเงินไม่ได้จนกว่าจะเปิดรอบขายใหม่ — ขึ้น production แล้ว 2026-10-08 22:22 (PR #88 · CI run 37800201791 · backup `posmobileorderdb-20261008-222119.dump` · migration `20261008120000_closing_sales_resumed` additive + backfill · `_prisma_migrations` = 45 · สลับไป green)**:
`CashierClosing.salesResumedAt` (null = ยังไม่เปิด) · **ตัดสินที่ `getSalesLock()` ใน `lib/queries.ts` ที่เดียว** (รอบล่าสุดของ **วันนี้** ของคนนั้นที่ไม่ถูก reopen และ salesResumedAt null) ·
**ทุก action ที่ขายใหม่หรือรับเงินต้องเรียก `salesLockError()` (`lib/sales-lock.ts`) ก่อนเขียน** — ตอนนี้: `confirmMobilePayment` · `prepareStaffPromptPay` · `createTakeawaySale` · `createSale` ·
**(2026-10-09 เจ้าของสั่ง "ต้องไม่ให้ขายเลย" · ขึ้น production แล้ว PR #90 · เจ้าของลองหน้าจริงผ่าน)** + `openTableSession` (ฝั่งพนักงาน) · `createStaffTableOrder` · `checkInBooking` · จอขายล็อกแล้วแสดงกล่อง "ปิดรอบไปแล้ว" แทนเมนูทั้งหน้า (`SalesLockBanner block` + ปุ่มเปิดรอบขายใหม่ในตัวเมื่อมี `POS_CLOSING:ADD`) · ผังโต๊ะ/ปิดบิล/คิวนวดขึ้นแถบเตือน ·
ไม่ล็อก: ครัว/เสิร์ฟ/เริ่มนวด/นวดเสร็จ/ยกเลิกรายการ · จองล่วงหน้า · รวมโต๊ะ · ลูกค้าสแกน QR สั่งเอง (ล็อกรายพนักงาน) · บิลที่ธนาคารปิดเอง (SYSTEM) · ล็อกรายคน · `resumeSales` (`POS_CLOSING:ADD`) ไม่แตะรอบที่ปิดแล้ว ·
backfill = รอบเดิมทุกแถวได้ salesResumedAt = closedAt (คนที่ปิดรอบไว้ก่อน deploy ไม่ถูกล็อกกะทันหัน) · ซ้อมบน dump 20261005-112543 แล้ว (42 → 45 · diff สะอาด)

**✅ ปิดร้าน / ลบร้าน — ขึ้น production แล้ว 2026-09-30 (PR #51 · CI run 36677663970 · `_prisma_migrations` = 41 · สลับไป blue · backup หลัง deploy `posmobileorderdb-20260930-134246.dump` · เจ้าของลองหน้าจริงผ่านแล้ว · migration 2 ไฟล์ `20260930120000_store_status_closed` (ADD VALUE แยก) → `…120100_store_close_columns` additive + CHECK)**:
การ์ด "ปิดร้าน / ลบร้าน" ท้าย `/mobile-order/settings` (OWNER · พิมพ์ชื่อร้านยืนยัน · ปิดต้องมีเหตุผลและไม่มีบิลค้าง) · `/no-store` มีรายการ "ร้านที่คุณปิดไว้" + ปุ่มเปิดอีกครั้ง ·
`/admin/stores` ตัวกรอง/ป้าย "ปิดโดยเจ้าของ" (`STORE_STATUS_CHIP` ใน `lib/format.ts`) · เทส `store-lifecycle.test.ts` 7 (รวม ★ ขายพร้อมกดลบ) + tenant-isolation +3 action

**✅ โมดูลต่อร้าน — ขึ้น production แล้ว 2026-09-30 15:48 (PR #53 · CI run 36691184302 · `_prisma_migrations` = 42 · สลับไป blue · backup ก่อน merge `posmobileorderdb-20260930-154020.dump`) · migration `20260930150000_store_modules` additive ไม่มี backfill — ทุกร้านได้ครบเหมือนเดิม)**: 5 กลุ่ม
ขายอาหาร/QR (แกน) · ร้านนวด/สปา · คลังสินค้า+ขายสินค้า · สมาชิกสะสมแต้ม · รายงาน · ผู้ดูแลตั้งรายร้าน ไม่ผูกราคา (ตัดสินใจ 2026-09-30 — ต่อยอดผูกแพ็กเกจทีหลังได้โดยไม่แก้ด่าน) ·
ดูกติกาข้อ 13 · เทส `store-modules.test.ts` 6

**✅ ส่วนลดบิลโต๊ะ — ขึ้น production แล้ว 2026-10-05 13:40 (PR #65 · CI run 37272904941 · backup `posmobileorderdb-20261005-112543.dump` ซ้อมบนสำเนาแล้ว · `_prisma_migrations` = 43 · สลับไป green · migration `20261005090000_table_session_discount` additive + CHECK · ไม่มี env)**: `TableSession.discountMode/discountValue/discountNote`
(เก็บชนิด+ค่า ไม่ใช่ยอดบาท — ลด % แล้วสั่งเพิ่ม ส่วนลดโตตาม) · ตั้งด้วย `setSessionDiscount` (`MO_TABLES:EDIT` · conditional update เฉพาะบิลที่ยังเปิด) บนหน้าปิดบิล ·
**ยอดบาทคิดที่ `computeBillTotals(lines, servicePercent, session)` ที่เดียว** — หักจากค่าอาหารก่อนแล้วคิดค่าบริการจากยอดหลังหัก · `Sale.subtotal` = ค่าอาหาร + ค่าบริการ, `Sale.discount` = ส่วนลด ·
**จุดคิดยอดบิลโต๊ะใหม่ต้องดึง `SESSION_DISCOUNT_SELECT` แล้วส่ง session เข้าไปด้วย** ไม่งั้นลูกค้า/QR ธนาคารเห็นยอดก่อนหัก · QR ที่ออกก่อนแก้ส่วนลด: หน้าปิดบิลบังคับสร้างใหม่ และเงินโอนที่ไม่พอถูก `verifiedAmount` ปฏิเสธ

**✅ 20h กระดานห้องตรงกับตารางจอง + ปุ่มสถานะ + ทิกเก็ตจัดห้อง (2026-10-08 · PR #75–#79 ขึ้น production แล้ว · ไม่มี migration/env)**: **กระดาน `/spa/board` คิดสถานะจาก `Booking.status` เป็นหลัก**
(`getSpaBoard(storeId, { dayKey, now })` — ห้ามกลับไปใช้ "ตอนนี้อยู่ในช่วงเวลาจองไหม" เพราะเคยทำให้ห้องขึ้นใช้งานทั้งที่ลูกค้ายังไม่มา/ว่างทั้งที่นวดเลยเวลา) ·
รายการ "กำลังทำ" แบบ walk-in นับเฉพาะบิลที่เปิดวันนี้ · `?date=` วันอื่นไม่มีสถานะสด · ตารางจองมีปุ่ม เช็กอิน/เริ่มนวด/เสร็จแล้ว (`startBookingService`/`finishBookingService`
เดินคิว + บรรทัดในบิลในทรานแซคชันเดียว) + พิมพ์ทิกเก็ต `/tickets/booking/[bookingId]` · เทส `spa-board.test.ts`
· **(2026-10-08) ตารางจอง + กระดานห้องนวด รวมเป็นหน้าเดียว "คิวนวด" `/spa/bookings?tab=now|timeline|list`** (ไม่ระบุแท็บ: วันนี้ = ตอนนี้ · วันอื่น = ตารางเวลา) ·
`/spa/board` เหลือแค่ redirect ไปแท็บ "ตอนนี้" · เมนูเดียว "คิวนวด" พร้อม badge `countSpaQueueActions()` · **คิวจองไม่อยู่ในหน้าแจ้งเตือน/badge แจ้งเตือนแล้ว**
(`listServicesAwaitingStart(..., { excludeBooked: true })` เหลือห้อง walk-in) — เพิ่มการเตือนเรื่องคิวใหม่ให้ใส่ที่ badge คิวนวด ไม่ใช่หน้าแจ้งเตือน
· **กระดานแบบการ์ด** (`components/spa-board.tsx` · page แค่ดึงข้อมูล) — การ์ดต่อห้อง/พนักงาน แถบความคืบหน้าเดินเอง คิวถัดไป ปุ่มบนการ์ด ไทม์ไลน์ย่อ ·
**ชื่อ/สีสถานะคิวอยู่ที่ `lib/booking-status.ts` + token `--q-*` ใน globals.css ที่เดียว** (ตารางจองกับกระดานใช้ร่วม · เจ้าของสั่งให้แต่ละสถานะสีคนละโทนชัด ๆ — ห้ามกลับไปใช้ `--success`/`--brand` กับสถานะคิว)

**พนักงานแบบ username + รหัสผ่าน (2026-11-03 — โค้ดเสร็จ รอ merge/deploy)**: เจ้าของร้านเพิ่มพนักงานที่ `/users` ด้วยชื่อผู้ใช้ + รหัสผ่าน + เลือกบทบาท **โดยไม่ต้องส่งอีเมลเชิญ** (`createStaffAccount` ใน `app/actions/staff-accounts.ts` · `requireOwner()` · สร้างผ่าน `internalAdapter` + `emailVerified = true`) · ปลั๊กอิน `username` ของ Better Auth (migration `20261103090000_add_username_and_managed_staff` additive: `User.username` unique ทั้งระบบ, `displayUsername`, `managedByStoreId`) · อีเมลสังเคราะห์ `<username>@staff.invalid` (`lib/staff-account.ts` — สมัครเองด้วยโดเมนนี้ถูกปฏิเสธใน `lib/auth.ts`) · หน้า `/login` ช่องเดียวรับอีเมลหรือชื่อผู้ใช้ (มี `@` = อีเมล) · **การยืนยันอีเมลใช้เฉพาะเจ้าของที่สมัครเองผ่าน `/register`** · เจ้าของรีเซ็ตรหัสผ่านได้เฉพาะบัญชีที่ร้านนี้สร้าง (`managedByStoreId = ร้านนี้` · ออกจากระบบทุกเครื่อง) · ถอดพนักงานที่ร้านสร้างให้ (`removeStoreMember`) = ลบ session + credential ด้วย (ไม่งั้นไปสร้างร้านทดลองเองได้) แต่แถว user ยังอยู่ให้บิลเก่าอ้างชื่อ · ระบบเชิญทางอีเมลเดิมยังอยู่ · พนักงานผูกร้านเดียวในรอบแรก · ไม่มี env ใหม่ · เทส `staff-accounts.test.ts` 8 เคส

**✅ น้อง Berry ผู้ช่วย AI (Phase 22) + CSV บิล + พนักงานแบบ username + แถบตะกร้ามือถือ — ขึ้น production 2026-12-10 (PR #93–#95 · cb0b5cd · backup `posmobileorderdb-20261210-192311.dump` · migration 3 ไฟล์)**:
ผู้ช่วยปิดอยู่เป็นค่าเริ่มต้น (key บน VPS + `Store.aiEnabled`) · ชื่อ "น้อง Berry" (`ASSISTANT_NAME` ใน `lib/ai/suggestions.ts`) ลงท้าย "ค่ะ" · ทางเข้าคือปุ่มลอยมุมขวาล่าง ไม่มีเมนู ·
คำตอบจัดรูปที่ `components/assistant-answer.tsx` (ห้ามใช้ HTML จากโมเดล · ลิงก์ได้เฉพาะ `/guide`)
· 🔥 deploy ล้ม `Get "https://ghcr.io/v2/": denied` = PAT ใน secret `GHCR_PAT` หมดอายุ — สร้างใหม่ (`read:packages`) แล้ว `gh run rerun <id> --failed`

**ยังไม่ได้ทำ**: **Phase 11 (LINE — เจ้าของสั่งข้ามไปก่อน 2026-09-16)** · เปิดใช้ 15b/15c จริง (รอ API key ตรวจสลิป / ย้าย credential SCB ของร้าน default) ·
ทดสอบสแกน QR ด้วยมือถือจริง (Phase 9) · **Phase 18 เว็บสาธารณะค้นหาร้าน (`/explore` + Longdo Map + รีวิว) — ⛔ ยกเลิกแล้ว ไม่ทำในโปรเจกต์นี้ (เจ้าของสั่ง 2026-09-22) ห้ามหยิบมาทำ** — Phase 5 ปิดครบแล้ว 2026-09-17 (สมัครด้วยอีเมลจริงผ่าน: อีเมลเข้ากล่องหลัก · ยืนยันแล้วล็อกอินได้) —
ลำดับงานทั้งหมดอยู่ที่ [`Docs/spec.md` §8](Docs/spec.md)

> ✅ **production รัน schema ครบถึง `20260914120000_add_multi_tenant` (Phase 13) แล้ว — 2026-09-15**
> ลำดับที่ใช้จริงและควรใช้ซ้ำกับ migration ใหญ่ครั้งหน้า: ซ้อมบนสำเนา dump production ในเครื่อง →
> `bash ops/backup-db.sh` บน VPS (จาก cmd ของเจ้าของ: `ssh posmobileorder "cd /home/deploy/posmobileorder && bash ops/backup-db.sh"` — ไม่ `cd` ก่อน = หาไฟล์ไม่เจอ) + `scp` ลง `D:\MJD_Backup` → merge → CI `migrate deploy` + สลับสี →
> ตรวจ `_prisma_migrations`/backfill ในฐานจริง + ยืนยันว่า image ใน container มีโค้ดใหม่ (`ls .next/server/app/...`
> หา route ใหม่) ไม่ใช่แค่ `/api/health` · **ห้าม merge migration ใหญ่วันที่ร้านเปิดขายอยู่**
> · วิธีซ้อม: `docker cp <dump> posmobileorder-postgres:/tmp/prod.dump` → `pg_restore` ลงฐานชื่อลงท้าย `_test`
> → `DATABASE_URL=<ฐานนั้น> npx prisma migrate deploy` → `migrate diff --exit-code` (ใน Git Bash ต้องตั้ง
> `MSYS_NO_PATHCONV=1` ไม่งั้น `/tmp` ถูกแปลงเป็นพาธ Windows)

**✅ deploy ขึ้น production แล้ว (2026-09-02): https://posqr.jayjayservices.com**
CI/CD อัตโนมัติจาก `main` ทำงานจริง — push → test → build+push image ไป `ghcr.io` → scp compose +
`up -d` + `migrate deploy` (ตั้งแต่ Phase 5 เปลี่ยนเป็น pull → migrate → `ops/switch-deploy.sh`) บน VPS `138.252.93.119` (user `deploy`) · nginx + HTTPS (Let's Encrypt,
ต่ออายุอัตโนมัติ) · PostgreSQL 18 ในคอนเทนเนอร์ `posmobileorder-db` · `/api/health` ตอบ 200
· **(2026-09-24) workflow มี `concurrency`**: push main ทั้งสาย test → build → deploy รันทีละรอบในกลุ่ม `release-main` และ**ไม่ยกเลิกรอบที่กำลังรัน**
(ตัดกลาง migrate/สลับสี = production พัง · build ซ้อนกันทำให้ `:latest` เป็นโค้ดเก่าได้) · merge หลาย PR ติดกันได้เลย ไม่ต้องรอทีละตัว
— รอบกลางที่ยังรอคิวอาจขึ้น cancelled ซึ่งปกติ (รอบล่าสุดมีทุก commit) · PR แยกกลุ่มของตัวเองและยกเลิกรอบเก่าได้

**✅ Phase 5 ทำบน VPS จริงแล้ว (2026-09-04)** — เหลือเฉพาะที่ต้องรอ API key:

| งาน | สถานะ |
|---|---|
| SSH hardening + fail2ban | ✅ `passwordauthentication no` + `permitrootlogin no` · ตรวจจากภายนอกแล้ว key เข้าได้ / password ถูกปฏิเสธ |
| UFW | ✅ `active` เปิดเฉพาะ OpenSSH / 80 / 443 |
| zero-downtime blue/green | ✅ วัดจริง **36 คำขอ ล้ม 0 ครั้ง** ตอนสลับสี |
| rollback | ✅ `latest` ↔ `previous` ผ่านทั้งสองทาง แบบไม่มี downtime |
| health alert | ✅ cron ทำงาน + **ส่งอีเมลจริงผ่านครบทั้งสองทิศทาง** (ปกติ→ล่ม, ล่ม→ปกติ) |
| อีเมลจริง | ✅ `.env` บน server มี `RESEND_API_KEY`/`MAIL_FROM` แล้ว · ยิง Resend ตรง ๆ ได้ 200 + message id |

> ⚠️ `ALERT_EMAIL` ต้องเป็นกล่องจดหมายที่ **รับอีเมลขาเข้าได้จริง** — `mail.jayjayservices.com`
> และ `jayjayservices.com` **ไม่มี MX เลย** (ตั้งไว้ส่งออกอย่างเดียว: SPF/DKIM ของ Resend +
> MX ที่ `send.mail.` ไว้รับ bounce ให้ Amazon SES) การตั้งเป็น `no-reply@` ของโดเมนตัวเอง
> จะทำให้อีเมลแจ้งเตือน hard-bounce ทุกฉบับ = service ล่มแล้วไม่มีใครรู้
> · `MAIL_FROM` (ผู้ส่ง) กับ `ALERT_EMAIL` (ผู้รับ) เป็นคนละบทบาทกัน อย่าสลับกัน

> 🐞 **กับดักที่เจอจริง**: host ของ VPS **ไม่มี `node`** (อยู่แต่ในคอนเทนเนอร์ของแอป) `json_str()`
> ใน `ops/lib-common.sh` จึงตกไปใช้ fallback sed เสมอ — ของเดิมใช้ `s/$/\\n/` ที่ sed มองว่า
> "ทุกบรรทัด" รวมบรรทัดสุดท้าย เลยเติม `\n` ต่อท้าย subject ทำให้ Resend ตอบ 422 และ
> **อีเมลแจ้งเตือนไม่เคยส่งออกได้เลย** · แก้แล้ว แต่เวลาแตะสคริปต์ ops ต้องทดสอบเส้นทาง sed เสมอ

**สถาปัตยกรรมบน VPS หลัง Phase 5:** แอปรันสองสีสลับกัน `posmobileorder-app-blue` (127.0.0.1:3001) /
`posmobileorder-app-green` (3002) · nginx ชี้ผ่าน `upstream pos_app` ใน `/etc/nginx/conf.d/pos-upstream.conf`
ที่ `ops/switch-deploy.sh` เขียนทับทุกครั้ง · คอนเทนเนอร์เดิมชื่อ `posmobileorder-app` **ไม่มีแล้ว**

> ⚠️ **`deploy` ไม่มี `NOPASSWD:ALL` อีกแล้ว** — ไฟล์ `/etc/sudoers.d/90-deploy` ถูกลบทิ้ง (สำเนาอยู่ที่
> `/root/90-deploy.removed-by-claude.bak`) เพราะใครได้ SSH key ของบัญชีนี้ไป — ซึ่งเก็บใน GitHub Secrets
> ของ CI ด้วย — ก็ได้ root ทันทีโดยไม่ต้องรู้ความลับอะไรเพิ่ม · sudo ทั่วไปต้องใส่รหัสผ่านแล้ว
> เหลือ NOPASSWD เฉพาะ 3 คำสั่งที่ CI ต้องใช้ (`nginx -t`, `nginx -s reload`, `tee` ไฟล์ upstream)

`requireEmailVerification` เปิดเป็น `true` แล้ว และมีหน้า `/verify-email` + ปุ่มส่งอีเมลยืนยันซ้ำบน `/login`
— บัญชีที่สร้างด้วย `pnpm db:create-user` ถูกตั้ง `emailVerified = true` มาแล้วจึงล็อกอินได้ตามปกติ

**ระบบสิทธิ์ตามบทบาท (Role-Based Permission) ทำครบแล้ว** — `Role`/`RolePermission` ต่อร้าน (Phase 13) + matrix F1–F9 และ
Phase 16 ครอบ MJD Mobile Order (`MO_*`) · หน้า `/roles` แก้ matrix · `/users` ผูกบทบาท · STAFF ที่ `roleId = null` เข้าได้เฉพาะ
`/settings` ตาม §4 (ตั้งแต่ Phase 16 ไม่มีทางลัดผ่านหน้า Mobile Order อีกแล้ว) · OWNER ได้เต็มทุก resource โดยไม่ต้องมี Role

## 🍽️ MJD Mobile Order (Phase 6–12)

Channel ที่สอง (สั่งอาหารผ่าน QR Code สำหรับร้านอาหารแบบ table service) — **Phase 6–10 และ 12 ทำเสร็จแล้ว
เหลือ Phase 11 (LINE) อย่างเดียว** ทุกบิลของ Mobile Order ปิดลงตาราง
`Sale`/`SaleItem` ที่สร้างใน Phase 2.5 — เอนทิตี `Table`, `TableSession`, `MenuItem`,
`ModifierGroup`/`ModifierOption`, `MobileOrder`/`MobileOrderItem`, `QRCode`, `Notification`,
`LineNotificationLog`, `StoreSettings`, `Member`/`MemberPointTransaction` และ route `/mobile-order/*`,
`/order/[qrToken]/*` สร้างไล่มาตั้งแต่ Phase 6 (วางฐาน schema/table-session) ตามลำดับใน spec

ที่ที่ต้องดูก่อนเริ่มงานส่วนนี้:
- [`Docs/spec.md` §2 Data Model](Docs/spec.md) — หัวข้อ "MJD Mobile Order — Data Model" (เอนทิตี + enum ใหม่
  ทั้งหมด, การแก้ `Sale`/`PaymentMethod`)
- [`Docs/spec.md` §3](Docs/spec.md) — หัวข้อ "MJD Mobile Order — กติกาธุรกิจ" (เปิด/ปิด/รวมโต๊ะ, สถานะรายการ
  อาหาร + ยกเลิกรายการ, วงจรชีวิต QR, การชำระเงิน/ปิดบิลอัตโนมัติ, LINE, CRM)
- [`Docs/spec.md` §5 F11–F22](Docs/spec.md) — feature + acceptance criteria ทั้งหมด
- [`Docs/spec.md` §6a Routes/UI](Docs/spec.md) — route ฝั่งลูกค้า/พนักงาน/ครัว + หมายเหตุ realtime (**SSE ผ่าน `lib/realtime.ts`** ตั้งแต่ 2026-09-16 — เดิมร่างเป็น Socket.IO
  สำหรับ staff/kitchen, polling สำหรับลูกค้า)
- [`Docs/spec.md` §8 Phase 6–12](Docs/spec.md) — ลำดับงานและกับดักที่คาดไว้ล่วงหน้า (race condition ยกเลิก
  รายการ vs ครัวเริ่มทำ, webhook ซ้ำ/ไม่เรียงลำดับ, dynamic QR reuse-after-payment)

ดูกติกาโค้ดที่ต้องทำตามตั้งแต่เริ่ม Phase 6 ใน [กติกาที่ห้ามละเมิด](#กติกาที่ห้ามละเมิด) ข้อ 7–8 ด้านบน
