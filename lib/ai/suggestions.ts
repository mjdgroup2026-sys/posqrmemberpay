import type { PermissionAction, ResourceKey } from "@/generated/prisma/client"

/// ชื่อของผู้ช่วย (เจ้าของตั้ง 2026-12-10)
export const ASSISTANT_NAME = "น้อง Berry"

/// ปุ่มคำถามตัวอย่างตามสิทธิ์ของผู้ใช้ — ใช้ร่วมกันทั้งหน้า /assistant และหน้าต่างลอย
export function assistantSuggestions(granted: Partial<Record<ResourceKey, readonly PermissionAction[]>>): string[] {
  const can = (resource: ResourceKey) => granted[resource]?.includes("VIEW") ?? false
  return [
    ...(can("REPORTS") ? ["สรุปวันนี้ให้หน่อย", "เมื่อวานขายได้เท่าไร"] : []),
    ...(can("POS_CLOSING") ? ["วันนี้ฉันปิดยอดแล้วหรือยัง", "ปิดยอดทำยังไง"] : []),
    ...(can("MO_NOTIFICATIONS") ? ["มีบิลรอธนาคารยืนยันไหม"] : []),
    ...(can("MO_TABLES") ? ["เปิดโต๊ะและปิดบิลทำยังไง"] : []),
  ].slice(0, 4)
}
