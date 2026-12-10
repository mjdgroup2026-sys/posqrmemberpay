"use client"

import { useEffect, useRef, useState } from "react"
import { AssistantAnswer } from "@/components/assistant-answer"
import { IconSend, IconSpinner } from "@/components/icons"
import { ASSISTANT_NAME } from "@/lib/ai/suggestions"

/// กล่องแชตผู้ช่วย AI (Phase 22) — ประวัติอยู่ใน state เท่านั้น (ไม่เก็บลงฐาน/เบราว์เซอร์)
/// คำตอบแสดงเป็นข้อความธรรมดา ลิงก์กดได้เฉพาะหัวข้อคู่มือของระบบ ไม่โหลดรูป/ลิงก์ภายนอกจากโมเดล

type Message = { role: "user" | "assistant"; content: string; failed?: boolean }

/// เพดานเดียวกับ assistantRequestSchema
const MAX_HISTORY = 12
const MAX_QUESTION = 1000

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
  const log = useRef<HTMLDivElement>(null)
  // คำถามตัวอย่างกินที่ — ซ่อนเมื่อได้คำตอบแรกแล้ว (ถามไม่สำเร็จยังกดซ้ำได้)
  const answered = messages.some((m) => m.role === "assistant" && !m.failed)

  // เลื่อนให้คำถามล่าสุดอยู่บนสุด คำตอบยาวจะได้เริ่มอ่านจากต้น · เลื่อนเฉพาะในกล่อง ไม่เลื่อนทั้งหน้า
  useEffect(() => {
    const box = log.current
    const question = box?.querySelector<HTMLElement>("[data-question]:last-of-type")
    if (box && question) box.scrollTop = question.offsetTop - box.offsetTop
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
    <div className="card-ui card-pad assistant-chat">
      <div ref={log} aria-live="polite" className="assistant-log">
        {messages.length === 0 ? <p className="t-small">สวัสดีค่ะ {ASSISTANT_NAME} เองค่ะ เริ่มจากคำถามตัวอย่างด้านล่าง หรือพิมพ์คำถามของคุณได้เลยค่ะ</p> : null}
        {messages.map((message, index) =>
          message.failed ? (
            <p key={index} className="alert-banner warning">
              {message.content}
            </p>
          ) : message.role === "user" ? (
            <article key={index} data-question className="t-body assistant-question">
              {message.content}
            </article>
          ) : (
            <div
              key={index}
              className="t-body assistant-reply"
            >
              <AssistantAnswer text={message.content} />
            </div>
          ),
        )}
        {pending ? (
          <p className="t-small row" style={{ gap: 8 }}>
            <IconSpinner size={16} className="animate-spin" aria-hidden /> กำลังดูข้อมูล…
          </p>
        ) : null}
      </div>

      {suggestions.length > 0 && !answered ? (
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
          placeholder={`ถาม ${ASSISTANT_NAME}`}
          aria-label={`คำถามถึง ${ASSISTANT_NAME}`}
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
