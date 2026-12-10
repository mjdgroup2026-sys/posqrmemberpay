import "server-only"
import { canView, type AiActor } from "@/lib/ai/actor"
import { CLOSING_CHANNEL_LABEL, CLOSING_CHANNELS, bucketByChannel } from "@/lib/closing-channels"
import { businessDayKey, parseBusinessDayKey } from "@/lib/day"
import { formatDateTime } from "@/lib/format"
import { hasModule } from "@/lib/modules"
import { placeLabel } from "@/lib/order-label"
import {
  getDayClosings,
  getLowStockCount,
  getLowStockProducts,
  getOpenSalesSummary,
  getPaymentBreakdown,
  getSalesByKind,
  getStoreDaySummary,
  listClosings,
  listPaymentsAwaitingCallback,
  listSales,
  type ClosingView,
} from "@/lib/queries"
import type { ResourceKey } from "@/generated/prisma/client"

/// สรุปประจำวันของผู้ช่วย AI (F35)
///
/// **ตรวจสิทธิ์รายส่วนที่นี่** — ผู้ช่วยต้องไม่เปิดเผยเกินกว่าที่ผู้ถามเห็นบนหน้าจอ (ตารางใน Docs/spec.md §8 Phase 22)
/// ส่วนที่ดูไม่ได้คืน `status` บอกเหตุผล ห้ามคืนเป็น 0 · ตัวเลขทุกตัวมาจาก query เดียวกับหน้ารายงาน/ปิดยอด
/// ส่งออกเฉพาะฟิลด์ที่ต้องใช้ตอบ — ไม่มีอีเมล เบอร์โทร ref1 หรือข้อมูลสลิป

const MAX_ROWS = 20

type Denied = { status: "no_permission" | "module_off" }
const NO_PERMISSION: Denied = { status: "no_permission" }
const MODULE_OFF: Denied = { status: "module_off" }

/// สิทธิ์ที่ทำให้สรุปประจำวันมีอย่างน้อยหนึ่งส่วนให้ตอบ — ไม่มีเลย = ไม่ประกาศ tool
export const SUMMARY_RESOURCES: readonly ResourceKey[] = [
  "REPORTS",
  "POS_HISTORY",
  "POS_CLOSING",
  "CLOSING_VARIANCE",
  "MO_NOTIFICATIONS",
  "PRODUCTS",
]

function activeRounds(rounds: ClosingView[]) {
  return rounds.filter((round) => !round.reopened)
}

/// ยอดขาด/เกินต่อช่องทางที่กรอกยอดจริงไว้ — ค่ามาจาก closingView() ตัวเดียวกับหน้าปิดยอด
function differences(round: ClosingView) {
  return round.channels
    .filter((line) => line.difference !== null)
    .map((line) => ({ channel: CLOSING_CHANNEL_LABEL[line.channel], difference: line.difference }))
}

async function salesSection(actor: AiActor, day: string) {
  if (!hasModule(actor.disabledModules, "REPORTS")) return MODULE_OFF
  if (!canView(actor, "REPORTS")) return NO_PERMISSION
  const range = { from: day, to: day }
  const [byKind, payments] = await Promise.all([getSalesByKind(actor.storeId, range), getPaymentBreakdown(actor.storeId, range)])
  const { totals } = bucketByChannel(payments)
  return {
    status: "ok" as const,
    netTotal: byKind.grandTotal,
    billCount: byKind.bills,
    food: byKind.kinds.FOOD.revenue,
    spaService: byKind.kinds.SERVICE.revenue,
    products: byKind.kinds.PRODUCT.revenue,
    serviceCharge: byKind.serviceCharge,
    discount: byKind.discount,
    byPaymentChannel: CLOSING_CHANNELS.filter((c) => totals[c] > 0).map((c) => ({ channel: CLOSING_CHANNEL_LABEL[c], total: totals[c] })),
  }
}

async function voidedSection(actor: AiActor, day: string) {
  if (!canView(actor, "POS_HISTORY")) return NO_PERMISSION
  const rows = await listSales(actor.storeId, { from: day, to: day, status: "VOIDED" })
  return {
    status: "ok" as const,
    count: rows.length,
    bills: rows.slice(0, MAX_ROWS).map((sale) => ({
      saleNumber: sale.saleNumber,
      total: sale.total,
      reason: sale.voidReason,
      voidedBy: sale.voidedByName,
    })),
  }
}

/// สรุปรอบทั้งร้าน — หน้าจอแสดงส่วนนี้ท้าย /pos/closing จึงต้องมีทั้ง POS_CLOSING และ REPORTS
async function storeClosingSection(actor: AiActor, date: Date) {
  if (!hasModule(actor.disabledModules, "REPORTS")) return MODULE_OFF
  if (!canView(actor, "REPORTS") || !canView(actor, "POS_CLOSING")) return NO_PERMISSION
  const summary = await getStoreDaySummary(actor.storeId, date)
  return {
    status: "ok" as const,
    cashiers: summary.byCashier
      .filter((row) => !row.isSystem)
      .map((row) => ({ name: row.name, billCount: row.billCount, totalSales: row.totalSales, closedRounds: row.rounds, unclosedBills: row.openBills })),
  }
}

async function myClosingSection(actor: AiActor, date: Date) {
  if (!canView(actor, "POS_CLOSING")) return NO_PERMISSION
  const [open, rounds] = await Promise.all([
    getOpenSalesSummary(actor.storeId, actor.userId, date),
    getDayClosings(actor.storeId, actor.userId, date),
  ])
  return {
    status: "ok" as const,
    // โมเดลเคยเอายอดของผู้ถามไปตอบว่าเป็นของเพื่อนร่วมงาน — ระบุเจ้าของตัวเลขไว้ในข้อมูลเลย
    belongsTo: `${actor.userName} (ผู้ถามเอง) เท่านั้น ไม่ใช่ของพนักงานคนอื่น`,
    unclosed: { billCount: open.billCount, totalSales: open.totalSales },
    rounds: activeRounds(rounds).map((round) => ({ round: round.roundNo, totalSales: round.totalSales, differences: differences(round) })),
  }
}

async function allVarianceSection(actor: AiActor, date: Date) {
  if (!canView(actor, "CLOSING_VARIANCE")) {
    return { ...NO_PERMISSION, note: "ผู้ถามดูส่วนต่างปิดยอดของพนักงานคนอื่นไม่ได้" }
  }
  const rounds = await listClosings(actor.storeId, { date, limit: 100 })
  return {
    status: "ok" as const,
    rounds: rounds
      .filter((round) => !round.reopened)
      .map((round) => ({ cashier: round.cashierName, round: round.roundNo, totalSales: round.totalSales, differences: differences(round) })),
  }
}

async function awaitingBankSection(actor: AiActor) {
  if (!canView(actor, "MO_NOTIFICATIONS")) return NO_PERMISSION
  const rows = await listPaymentsAwaitingCallback(actor.storeId)
  return {
    status: "ok" as const,
    asOf: "ตอนนี้",
    count: rows.length,
    bills: rows.slice(0, MAX_ROWS).map((row) => ({
      place: placeLabel(row.tableKind, row.tableCode),
      amount: row.amount,
      qrIssuedAt: formatDateTime(row.issuedAt),
    })),
  }
}

async function lowStockSection(actor: AiActor) {
  if (!hasModule(actor.disabledModules, "INVENTORY")) return MODULE_OFF
  if (!canView(actor, "PRODUCTS")) return NO_PERMISSION
  const [count, rows] = await Promise.all([getLowStockCount(actor.storeId), getLowStockProducts(actor.storeId, MAX_ROWS)])
  return {
    status: "ok" as const,
    asOf: "ตอนนี้",
    count,
    products: rows.map((p) => ({ name: p.name, quantity: p.quantity, unit: p.unit, reorderPoint: p.reorderPoint })),
  }
}

export async function getDailySummary(actor: AiActor, dateKey?: string, now: Date = new Date()) {
  const day = dateKey || businessDayKey(now)
  const date = parseBusinessDayKey(day, now)
  if (!date) return { error: "วันที่ไม่ถูกต้อง ต้องเป็น YYYY-MM-DD และไม่ใช่วันในอนาคต" }

  const [sales, voidedBills, storeClosing, myClosing, allStaffDifferences, awaitingBank, lowStock] = await Promise.all([
    salesSection(actor, day),
    voidedSection(actor, day),
    storeClosingSection(actor, date),
    myClosingSection(actor, date),
    allVarianceSection(actor, date),
    awaitingBankSection(actor),
    lowStockSection(actor),
  ])

  return {
    date: day,
    isToday: day === businessDayKey(now),
    sales,
    voidedBills,
    storeClosing,
    myClosing,
    allStaffDifferences,
    awaitingBank,
    lowStock,
  }
}
