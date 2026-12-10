"use client"

import { Fragment, useEffect, useRef, useState } from "react"
import { IconSend, IconSpinner } from "@/components/icons"

/// กล่องแชตผู้ช่วย AI (Phase 22) — ประวัติอยู่ใน state เท่านั้น (ไม่เก็บลงฐาน/เบราว์เซอร์)
/// คำตอบแสดงเป็นข้อความธรรมดา ลิงก์กดได้เฉพาะหัวข้อคู่มือของระบบ ไม่โหลดรูป/ลิงก์ภายนอกจากโมเดล

type Message = { role: "user" | "assistant"; content: string; failed?: boolean }

/// เพดานเดียวกับ assistantRequestSchema
const MAX_HISTORY = 12
const MAX_QUESTION = 1000

const GUIDE_LINK = /(\/guide(?:#[a-z0-9-]+)?)/g
const MARKDOWN_LINK = /\[([^\]]*)\]\((\/guide(?:#[a-z0-9-]+)?)\)/g

function AnswerText({ text }: { text: string }) {
  // โมเดลบางตัวยังใส่ลิงก์แบบ markdown มา — เหลือแค่ "ชื่อ ปลายทาง"
  const parts = text.replaceAll("**", "").replace(MARKDOWN_LINK, "$1 $2").split(GUIDE_LINK)
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <a key={index} href={part} target="_blank" rel="noopener" style={{ color: "var(--brand)", textDecoration: "underline" }}>
            คู่มือ
          </a>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  )
}

/// อ่าน SSE จนจบแล้วคืนคำตอบ — โยน Error พร้อมข้อความภาษาไทยเมื่อไม่สำเร็จ
async function readAnswer(response: Response): Promise<string> {
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? "ส่งคำถามไม่สำเร็จ กรุณาลองใหม่อีกครั้ง")
  }
  const text = await response.text()
  for (const block of text.split("\n\n")) {
    const event = /^event: (\w+)$/m.exec(block)?.[1]
    const data = /^data: (.*)$/m.exec(block)?.[1]
    if (!data) continue
    if (event === "answer") return (JSON.parse(data) as { answer: string }).answer
    if (event === "error") throw new Error((JSON.parse(data) as { message: string }).message)
  }
  throw new Error("การเชื่อมต่อขาดก่อนได้คำตอบ กรุณาลองใหม่อีกครั้ง")
}

export function AssistantChat({ storeId, suggestions }: { storeId: string; suggestions: string[] }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [pending, setPending] = useState(false)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: "end" })
  }, [messages, pending])

  async function ask(question: string) {
    const content = question.trim()
    if (!content || pending) return
    const next: Message[] = [...messages, { role: "user", content }]
    setMessages(next)
    setInput("")
    setPending(true)
    try {
      const history = next
        .filter((m) => !m.failed)
        .slice(-MAX_HISTORY)
        .map(({ role, content: text }) => ({ role, content: text }))
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ storeId, messages: history }),
      })
      const answer = await readAnswer(response)
      setMessages([...next, { role: "assistant", content: answer }])
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "ส่งคำถามไม่สำเร็จ กรุณาลองใหม่อีกครั้ง"
      setMessages([...next, { role: "assistant", content: message, failed: true }])
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="card-ui card-pad" style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 780 }}>
      <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 220, maxHeight: "55vh", overflowY: "auto" }}>
        {messages.length === 0 ? <p className="t-small">เริ่มจากคำถามตัวอย่างด้านล่าง หรือพิมพ์คำถามของคุณเอง</p> : null}
        {messages.map((message, index) =>
          message.failed ? (
            <p key={index} className="alert-banner warning">
              {message.content}
            </p>
          ) : (
            <div
              key={index}
              className="t-body"
              style={{
                alignSelf: message.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "88%",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
                padding: "8px 12px",
                borderRadius: 12,
                border: "1px solid var(--line)",
                background: message.role === "user" ? "var(--brand)" : "var(--surface)",
                color: message.role === "user" ? "var(--brand-ink)" : "var(--ink)",
              }}
            >
              {message.role === "assistant" ? <AnswerText text={message.content} /> : message.content}
            </div>
          ),
        )}
        {pending ? (
          <p className="t-small row" style={{ gap: 8 }}>
            <IconSpinner size={16} className="animate-spin" aria-hidden /> กำลังดูข้อมูล…
          </p>
        ) : null}
        <div ref={bottom} />
      </div>

      {suggestions.length > 0 ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => ask(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}

      <form
        className="row"
        style={{ gap: 8 }}
        onSubmit={(event) => {
          event.preventDefault()
          void ask(input)
        }}
      >
        <input
          className="input"
          style={{ flex: 1, minWidth: 0 }}
          value={input}
          maxLength={MAX_QUESTION}
          placeholder="พิมพ์คำถาม"
          aria-label="คำถามถึงผู้ช่วย AI"
          onChange={(event) => setInput(event.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={pending || !input.trim()}>
          <IconSend size={17} aria-hidden />
          ส่ง
        </button>
      </form>
      <p className="t-caption">คำตอบมาจาก AI อาจผิดพลาดได้ ตรวจตัวเลขสำคัญกับหน้ารายงานอีกครั้ง</p>
    </div>
  )
}
