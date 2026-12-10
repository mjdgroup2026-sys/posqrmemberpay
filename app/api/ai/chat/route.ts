import { AssistantUnavailable, runAssistant } from "@/lib/ai/chat"
import { takeQuestionSlot } from "@/lib/ai/rate-limit"
import { getCurrentPermissions } from "@/lib/permissions"
import { resolveStoreContext } from "@/lib/session"
import { assistantRequestSchema, firstIssueMessage } from "@/lib/validation"

/// แชตผู้ช่วย AI (Phase 22) — เฉพาะพนักงานที่ล็อกอินและมีสิทธิ์ AI_ASSISTANT · ฝั่งลูกค้าไม่มีทางเข้า
/// ตอบเป็น SSE: `status` ระหว่างทำงาน แล้ว `answer` หรือ `error` (ไม่ได้สตรีมทีละคำ)

export const dynamic = "force-dynamic"

const HEARTBEAT_MS = 15_000

function reject(status: number, error: string) {
  return Response.json({ error }, { status })
}

export async function POST(request: Request) {
  const context = await resolveStoreContext()
  if (!context.ok) {
    return context.reason === "UNAUTHENTICATED"
      ? reject(401, "กรุณาเข้าสู่ระบบก่อน")
      : reject(403, "ยังใช้ผู้ช่วยไม่ได้")
  }
  const permissions = await getCurrentPermissions()
  if (!permissions?.granted.AI_ASSISTANT?.includes("VIEW")) return reject(403, "คุณไม่มีสิทธิ์ใช้ผู้ช่วย AI")

  // รับเฉพาะ JSON — ฟอร์มข้ามเว็บส่งชนิดนี้ไม่ได้โดยไม่ผ่าน preflight
  if (!request.headers.get("content-type")?.includes("application/json")) return reject(415, "รูปแบบคำขอไม่ถูกต้อง")
  const parsed = assistantRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return reject(400, firstIssueMessage(parsed.error))

  // ใช้เทียบอย่างเดียว: แท็บที่ค้างจากร้านเดิมต้องไม่ส่งประวัติของร้านนั้นไปถามร้านใหม่
  if (parsed.data.storeId !== context.context.storeId) return reject(409, "มีการสลับร้าน กรุณารีเฟรชหน้านี้")

  const limited = takeQuestionSlot(context.context.user.id, context.context.storeId)
  if (limited) return reject(429, limited)

  const actor = {
    storeId: context.context.storeId,
    storeName: context.context.store.name,
    userId: context.context.user.id,
    userName: context.context.user.name,
    roleName: permissions.roleName,
    granted: permissions.granted,
    disabledModules: permissions.disabledModules,
  }

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      let open = true
      const push = (chunk: string) => {
        if (!open) return
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          open = false
        }
      }
      const send = (event: string, data: object) => push(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      const heartbeat = setInterval(() => push(": ping\n\n"), HEARTBEAT_MS)
      try {
        send("status", { message: "กำลังดูข้อมูล" })
        const { answer } = await runAssistant(actor, parsed.data.messages)
        send("answer", { answer })
      } catch (error) {
        if (!(error instanceof AssistantUnavailable)) console.error("[ai] ตอบคำถามไม่สำเร็จ", error)
        send("error", { message: "ผู้ช่วยตอบไม่ได้ในขณะนี้ (บริการ AI ไม่ว่างหรือโควตาเต็ม) กรุณาลองใหม่อีกครั้ง" })
      } finally {
        clearInterval(heartbeat)
        if (open) controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  })
}
