import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import type { ActionResult } from "@/lib/types"
import { businessDayKey } from "@/lib/day"
import {
  createTestProduct,
  disconnectTestDb,
  ensureTestStore,
  ensureTestUser,
  isTestDbReachable,
  OTHER_STORE_ID,
  resetDb,
  setStoreSettings,
  testPrisma,
  TEST_STORE_ID,
} from "../helpers/db"
import { makeFormData } from "../helpers/form"
import { setActiveTestStore, setTestUser } from "../helpers/session-mock"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock("@/lib/session", async () => (await import("../helpers/session-mock")).sessionMockModule())

const dbReady = await isTestDbReachable()

/// CSV ระดับบิล (1 แถว = 1 บิล) — ยอดต้องตรงกับรายงานเดิม, บิลยกเลิกมีสถานะ, ไม่หลุดข้ามร้าน, ต้องมีสิทธิ์รายงาน
describe.skipIf(!dbReady)("CSV ระดับบิล", () => {
  let createSale: (formData: FormData) => Promise<ActionResult<{ id: string }>>
  let voidSale: (formData: FormData) => Promise<ActionResult>
  let closeSessionWithPayment: typeof import("@/lib/close-session").closeSessionWithPayment
  let queries: typeof import("@/lib/queries")

  const today = businessDayKey()
  const range = { from: today, to: today }

  beforeAll(async () => {
    const sales = await import("@/app/actions/sales")
    createSale = sales.createSale as typeof createSale
    voidSale = sales.voidSale
    closeSessionWithPayment = (await import("@/lib/close-session")).closeSessionWithPayment
    queries = await import("@/lib/queries")
  })

  beforeEach(async () => {
    await resetDb()
    await ensureTestUser("owner", "เจ้าของ", { storeId: TEST_STORE_ID, role: "OWNER" })
    setTestUser("owner")
    setActiveTestStore(TEST_STORE_ID)
    await setStoreSettings({ hasKDS: false, serviceChargePercent: "10.00" })
  })

  afterAll(async () => {
    await disconnectTestDb()
  })

  /// POS 2 × 25 ลด 10 → 40 · บิลโต๊ะ: ข้าว 100 + ค่าบริการ 10% = 110
  async function sellTwoBills() {
    const product = await createTestProduct({ quantity: 10, price: "25.00" })
    const pos = await createSale(
      makeFormData({ items: JSON.stringify([{ productId: product.id, quantity: 2 }]), discount: "10", paymentMethod: "CASH", amountReceived: "100" }),
    )
    expect(pos.ok).toBe(true)

    const db = testPrisma()
    const menu = await db.menuItem.create({ data: { storeId: TEST_STORE_ID, name: "ข้าวผัด", price: "100.00" } })
    const table = await db.table.create({ data: { storeId: TEST_STORE_ID, code: "A1", status: "ORDERED" } })
    const session = await db.tableSession.create({ data: { storeId: TEST_STORE_ID, tableId: table.id } })
    await db.mobileOrder.create({
      data: {
        storeId: TEST_STORE_ID,
        tableSessionId: session.id,
        orderNumber: 1,
        items: { create: [{ menuItemId: menu.id, quantity: 1, unitPrice: "100.00", status: "SERVED" }] },
      },
    })
    const closed = await closeSessionWithPayment({ storeId: TEST_STORE_ID, sessionId: session.id, paymentMethod: "CASH", cashierId: "owner" })
    expect(closed.ok).toBe(true)
    return { posSaleId: pos.ok ? pos.data!.id : "" }
  }

  it("แยกยอดรายการ/ค่าบริการ/ส่วนลดต่อบิล และผลรวมตรงกับรายงานเดิม", async () => {
    await sellTwoBills()
    const rows = await queries.listBillsForExport(TEST_STORE_ID, range)
    expect(rows).toHaveLength(2)

    const pos = rows.find((r) => r.channel === "RETAIL_POS")!
    expect(pos).toMatchObject({ itemsTotal: 50, serviceCharge: 0, discount: 10, total: 40, tableCode: null, cashierName: "เจ้าของร้าน", status: "COMPLETED" })
    const table = rows.find((r) => r.channel === "MOBILE_ORDER")!
    expect(table).toMatchObject({ itemsTotal: 100, serviceCharge: 10, discount: 0, total: 110, tableCode: "A1" })

    // ★ ยอดสุทธิของทุกบิลรวมกันต้องเท่ายอดรวมของรายงานแยกประเภท
    const report = await queries.getSalesByKind(TEST_STORE_ID, range)
    expect(rows.reduce((sum, r) => sum + r.total, 0)).toBeCloseTo(report.grandTotal, 2)
    for (const r of rows) expect(r.itemsTotal + r.serviceCharge - r.discount).toBeCloseTo(r.total, 2)
  })

  it("บิลที่ยกเลิก: รวมพร้อมสถานะ/เหตุผล หรือตัดออกด้วย includeVoided = false", async () => {
    const { posSaleId } = await sellTwoBills()
    expect((await voidSale(makeFormData({ id: posSaleId, reason: "ลูกค้าเปลี่ยนใจ" }))).ok).toBe(true)

    const all = await queries.listBillsForExport(TEST_STORE_ID, range)
    expect(all).toHaveLength(2)
    expect(all.find((r) => r.status === "VOIDED")).toMatchObject({ voidReason: "ลูกค้าเปลี่ยนใจ" })
    expect(await queries.listBillsForExport(TEST_STORE_ID, range, false)).toHaveLength(1)
  })

  it("route: BOM + หัวตารางไทย + กันสูตร Excel + ไม่เห็นบิลร้านอื่น", async () => {
    await sellTwoBills()
    await testPrisma().sale.updateMany({ where: { storeId: TEST_STORE_ID, channel: "RETAIL_POS" }, data: { paymentReference: "=HYPERLINK(1)" } })
    await ensureTestStore({ id: OTHER_STORE_ID, slug: "test-b", name: "ร้าน B" })
    const other = await createTestProduct({ storeId: OTHER_STORE_ID, name: "ของร้านบี", quantity: 5 })
    await testPrisma().sale.create({
      data: {
        storeId: OTHER_STORE_ID,
        saleNumber: "INV-B00001",
        subtotal: "99.00",
        total: "99.00",
        paymentMethod: "CASH",
        amountReceived: "99.00",
        cashierId: "owner",
        items: { create: [{ productId: other.id, kind: "PRODUCT", name: "ของร้านบี", quantity: 1, unitPrice: "99.00", subtotal: "99.00" }] },
      },
    })

    const { GET } = await import("@/app/api/reports/bills-csv/route")
    const res = await GET(new NextRequest(`http://localhost/api/reports/bills-csv?from=${today}&to=${today}`))
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/csv")
    expect(res.headers.get("cache-control")).toBe("no-store")
    const bytes = new Uint8Array(await res.clone().arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])

    const text = await res.text()
    const lines = text.replace(/^﻿/, "").trim().split("\r\n")
    expect(lines[0]).toBe("วันที่,เวลา,เลขบิล,ช่องทาง,โต๊ะ/ห้อง,ยอดรายการ,ค่าบริการ,ส่วนลด,ยอดสุทธิ,วิธีชำระ,เลขอ้างอิง,ผู้ขาย,สมาชิก,สถานะ,เหตุผลยกเลิก")
    expect(lines).toHaveLength(3)
    expect(text).toContain("'=HYPERLINK(1)")
    expect(text).toContain("โต๊ะ/ห้อง,A1,100.00,10.00,0.00,110.00,เงินสด")
    expect(text).not.toContain("INV-B00001")

    const noVoid = await GET(new NextRequest(`http://localhost/api/reports/bills-csv?from=${today}&to=${today}&voided=0`))
    expect((await noVoid.text()).trim().split("\r\n")).toHaveLength(3)
  })

  it("ไม่ล็อกอิน = 401 · ไม่มีสิทธิ์รายงาน = 403", async () => {
    const { GET } = await import("@/app/api/reports/bills-csv/route")
    setTestUser(null)
    expect((await GET(new NextRequest("http://localhost/api/reports/bills-csv"))).status).toBe(401)

    await ensureTestUser("waiter", "เสิร์ฟ", { storeId: TEST_STORE_ID, role: "STAFF" })
    setTestUser("waiter")
    expect((await GET(new NextRequest("http://localhost/api/reports/bills-csv"))).status).toBe(403)
  })
})
