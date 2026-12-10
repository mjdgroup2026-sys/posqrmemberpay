"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { AssistantChat } from "@/components/assistant-chat"
import { IconAssistant, IconClose } from "@/components/icons"
import { ASSISTANT_NAME } from "@/lib/ai/suggestions"

/// ปุ่มลอยมุมขวาล่างของผู้ช่วย AI (Phase 22) — layout เป็นคนตัดสินว่าใครเห็น
///
/// ซ่อนบนหน้าที่ปุ่มลอยจะบังปุ่มรับเงิน/ปุ่มของครัว และบนหน้า /assistant ที่มีแชตอยู่แล้ว
/// ซ่อนด้วย `hidden` ไม่ถอด component เพื่อให้ประวัติแชตยังอยู่เมื่อกลับมาหน้าอื่น
const HIDDEN_ON = [
  /^\/assistant$/,
  /^\/pos$/,
  /^\/mobile-order\/pos$/,
  /^\/mobile-order\/kitchen$/,
  /^\/mobile-order\/tables\/[^/]+\/billing$/,
]

export function AssistantWidget({ storeId, suggestions }: { storeId: string; suggestions: string[] }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  // สร้างกล่องแชตเมื่อเปิดครั้งแรกเท่านั้น
  const [started, setStarted] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  return (
    <div className="assistant-widget" hidden={HIDDEN_ON.some((pattern) => pattern.test(pathname))}>
      {started ? (
        <section className="assistant-panel" role="dialog" aria-label={`${ASSISTANT_NAME} ผู้ช่วย AI`} hidden={!open}>
          <div className="assistant-panel-head">
            <h2 className="t-h3">{ASSISTANT_NAME} · ผู้ช่วย AI</h2>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`ปิด ${ASSISTANT_NAME}`} onClick={() => setOpen(false)}>
              <IconClose size={18} aria-hidden />
            </button>
          </div>
          <AssistantChat storeId={storeId} suggestions={suggestions} />
        </section>
      ) : null}
      {open ? null : (
        <button
          type="button"
          className="assistant-fab"
          aria-label={`เปิด ${ASSISTANT_NAME}`}
          title={`ถาม ${ASSISTANT_NAME}`}
          onClick={() => {
            setStarted(true)
            setOpen(true)
          }}
        >
          <IconAssistant size={24} aria-hidden />
        </button>
      )}
    </div>
  )
}
