import { requirePageAccess } from "@/lib/permissions"
import { assistantSuggestions } from "@/lib/ai/suggestions"
import { AssistantChat } from "@/components/assistant-chat"

export const metadata = { title: "น้อง Berry ผู้ช่วย AI" }

/// หน้าผู้ช่วย AI (Phase 22) — เฉพาะหลังบ้าน · เรื่องที่ถามได้ตามสิทธิ์ของผู้ใช้ (ด่านจริงอยู่ที่ tool)
export default async function AssistantPage() {
  const { storeId, id: userId, granted } = await requirePageAccess("AI_ASSISTANT")
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="t-h1">น้อง Berry ผู้ช่วย AI</h1>
          <p className="t-small">ถามวิธีใช้งานหรือขอสรุปข้อมูลของร้าน · ตอบเฉพาะเรื่องที่บทบาทของคุณมีสิทธิ์ดู · แก้ข้อมูลแทนไม่ได้</p>
        </div>
      </div>
      {/* key = สลับร้าน/ผู้ใช้แล้วประวัติแชตถูกล้าง */}
      <AssistantChat key={`${storeId}:${userId}`} storeId={storeId} suggestions={assistantSuggestions(granted)} />
    </>
  )
}
