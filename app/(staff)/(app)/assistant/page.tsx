import { requirePageAccess } from "@/lib/permissions"
import { AssistantChat } from "@/components/assistant-chat"

export const metadata = { title: "ผู้ช่วย AI" }

/// หน้าผู้ช่วย AI (Phase 22) — เฉพาะหลังบ้าน · เรื่องที่ถามได้ตามสิทธิ์ของผู้ใช้ (ด่านจริงอยู่ที่ tool)
export default async function AssistantPage() {
  const { storeId, id: userId, granted } = await requirePageAccess("AI_ASSISTANT")
  const can = (resource: keyof typeof granted) => granted[resource]?.includes("VIEW") ?? false

  const suggestions = [
    ...(can("REPORTS") ? ["สรุปวันนี้ให้หน่อย", "เมื่อวานขายได้เท่าไร"] : []),
    ...(can("POS_CLOSING") ? ["วันนี้ฉันปิดยอดแล้วหรือยัง", "ปิดยอดทำยังไง"] : []),
    ...(can("MO_NOTIFICATIONS") ? ["มีบิลรอธนาคารยืนยันไหม"] : []),
    ...(can("MO_TABLES") ? ["เปิดโต๊ะและปิดบิลทำยังไง"] : []),
  ].slice(0, 4)

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="t-h1">ผู้ช่วย AI</h1>
          <p className="t-small">ถามวิธีใช้งานหรือขอสรุปข้อมูลของร้าน · ตอบเฉพาะเรื่องที่บทบาทของคุณมีสิทธิ์ดู · แก้ข้อมูลแทนไม่ได้</p>
        </div>
      </div>
      {/* key = สลับร้าน/ผู้ใช้แล้วประวัติแชตถูกล้าง */}
      <AssistantChat key={`${storeId}:${userId}`} storeId={storeId} suggestions={suggestions} />
    </>
  )
}
