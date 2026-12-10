import { businessDayKey } from "@/lib/day"

/// จำกัดอัตราคำถาม (Phase 22) — โควตา LLM ใช้ร่วมกันทุกร้าน
/// นับในหน่วยความจำของโปรเซส: รีเซ็ตเมื่อ deploy/สลับสี (ยอมรับในเฟส 1)

export const USER_PER_MINUTE = 10
export const STORE_PER_DAY = 100

const userHits = new Map<string, number[]>()
const storeDays = new Map<string, { day: string; count: number }>()

/// null = ผ่าน (และนับแล้ว) · string = ข้อความปฏิเสธ
export function takeQuestionSlot(userId: string, storeId: string, now: Date = new Date()): string | null {
  const recent = (userHits.get(userId) ?? []).filter((at) => now.getTime() - at < 60_000)
  if (recent.length >= USER_PER_MINUTE) return "ถามถี่เกินไป กรุณารอสักครู่แล้วลองใหม่"

  const day = businessDayKey(now)
  const store = storeDays.get(storeId)
  const count = store?.day === day ? store.count : 0
  if (count >= STORE_PER_DAY) return `ร้านนี้ถามผู้ช่วยครบ ${STORE_PER_DAY} คำถามของวันนี้แล้ว พรุ่งนี้ถามได้อีกครั้ง`

  userHits.set(userId, [...recent, now.getTime()])
  storeDays.set(storeId, { day, count: count + 1 })
  return null
}

export function resetRateLimits() {
  userHits.clear()
  storeDays.clear()
}
