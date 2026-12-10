"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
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

/// "ย่อปุ่มไว้" จำต่อเครื่อง (localStorage) — เบราว์เซอร์ที่ปิด storage ยังย่อได้จนกว่าจะรีเฟรช
const MINIMIZED_KEY = "assistant-minimized"
const listeners = new Set<() => void>()
let fallback = false

function readMinimized() {
  try {
    return window.localStorage.getItem(MINIMIZED_KEY) === "1"
  } catch {
    return fallback
  }
}

function setMinimized(value: boolean) {
  fallback = value
  try {
    window.localStorage.setItem(MINIMIZED_KEY, value ? "1" : "0")
  } catch {}
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function AssistantWidget({ storeId, suggestions }: { storeId: string; suggestions: string[] }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  // สร้างกล่องแชตเมื่อเปิดครั้งแรกเท่านั้น
  const [started, setStarted] = useState(false)
  const minimized = useSyncExternalStore(subscribe, readMinimized, () => false)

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
            <h2 className="t-h3 row" style={{ gap: 8 }}>
              <IconAssistant size={28} aria-hidden style={{ color: "var(--brand)" }} />
              {ASSISTANT_NAME} · ผู้ช่วย AI
            </h2>
            <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label={`ปิด ${ASSISTANT_NAME}`} onClick={() => setOpen(false)}>
              <IconClose size={18} aria-hidden />
            </button>
          </div>
          <AssistantChat storeId={storeId} suggestions={suggestions} />
        </section>
      ) : null}
      {open ? null : minimized ? (
        <button type="button" className="assistant-tab" aria-label={`แสดง ${ASSISTANT_NAME}`} title={`แสดง ${ASSISTANT_NAME}`} onClick={() => setMinimized(false)}>
          <IconAssistant size={20} aria-hidden />
        </button>
      ) : (
        <>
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
            <IconAssistant size={40} aria-hidden />
          </button>
          <button type="button" className="assistant-min" aria-label={`ย่อ ${ASSISTANT_NAME}`} title="ย่อไว้ข้างจอ" onClick={() => setMinimized(true)}>
            −
          </button>
        </>
      )}
    </div>
  )
}
