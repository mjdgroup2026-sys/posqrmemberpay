import type { PermissionAction, ResourceKey, StoreModule } from "@/generated/prisma/client"

/// ผู้ถามของผู้ช่วย AI (Phase 22) — **สร้างจาก session ฝั่ง server เท่านั้น**
/// tool ทุกตัวรับค่านี้ ไม่มีพารามิเตอร์ใดที่ LLM ใช้เลือกร้านหรือเลือกผู้ใช้ได้
export type AiActor = {
  storeId: string
  storeName: string
  userId: string
  userName: string
  roleName: string | null
  granted: Partial<Record<ResourceKey, PermissionAction[]>>
  disabledModules: StoreModule[]
}

export function canView(actor: AiActor, resource: ResourceKey): boolean {
  return actor.granted[resource]?.includes("VIEW") ?? false
}
