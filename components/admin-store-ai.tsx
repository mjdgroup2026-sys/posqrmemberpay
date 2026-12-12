"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { setStoreAiEnabled } from "@/app/actions/admin"
import { IconSpinner } from "@/components/icons"

/// สวิตช์ผู้ช่วย AI รายร้าน (Phase 22) — ด่านจริงคือ requirePlatformAdmin() ใน action
export function AdminStoreAi({ storeId, enabled, configured }: { storeId: string; enabled: boolean; configured: boolean }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function toggle() {
    setPending(true)
    const formData = new FormData()
    formData.set("storeId", storeId)
    formData.set("enabled", String(!enabled))
    try {
      const result = await setStoreAiEnabled(formData)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message)
      router.refresh()
    } catch {
      toast.error("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง")
    } finally {
      setPending(false)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p className="t-small">
        สถานะ: {enabled ? "เปิดใช้" : "ปิดอยู่"} · คำถามและข้อมูลสรุปของร้านจะถูกส่งให้ผู้ให้บริการ AI (Gemini / Groq / Cloudflare)
        และโควตาใช้ร่วมกันทุกร้าน
      </p>
      {configured ? null : <p className="alert-banner warning">ยังไม่ได้ตั้ง API key บนเซิร์ฟเวอร์ — เปิดแล้วร้านจะยังไม่เห็นเมนู</p>}
      <p className="t-caption">เปิดแล้วใช้ได้เฉพาะเจ้าของร้าน จนกว่าเจ้าของจะติ๊กสิทธิ์ “ผู้ช่วย AI” ให้บทบาทอื่น</p>
      <div>
        <button type="button" className={enabled ? "btn btn-ghost" : "btn btn-primary"} onClick={toggle} disabled={pending}>
          {pending ? <IconSpinner size={17} className="animate-spin" aria-hidden /> : null}
          {enabled ? "ปิดผู้ช่วย AI" : "เปิดผู้ช่วย AI"}
        </button>
      </div>
    </div>
  )
}
