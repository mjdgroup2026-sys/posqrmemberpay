import "server-only"
import { DEFAULT_CLOUDFLARE_MODEL, DEFAULT_GEMINI_MODEL, DEFAULT_GROQ_MODEL, isCloudflareConfigured, isMockAi } from "@/lib/ai/config"

/// ตัวต่อ LLM (Phase 22) — Gemini, Groq และ Cloudflare Workers AI มี endpoint แบบ OpenAI-compatible ทั้งคู่ จึงใช้ตัวเดียว
/// fetch ตรง ไม่เพิ่ม SDK ของผู้ให้บริการ (แนวเดียวกับ lib/mail.ts)
/// **ห้าม log key หรือเนื้อหาคำถาม/คำตอบ**

export type ToolCall = {
  id: string
  type: "function"
  function: { name: string; arguments: string }
  /// ฟิลด์เฉพาะผู้ให้บริการ (เช่น thought signature ของ Gemini) — ต้องส่งกลับไปตามที่ได้มา
  [key: string]: unknown
}

export type LlmMessage = {
  role: "system" | "user" | "assistant" | "tool"
  content: string | null
  tool_calls?: ToolCall[]
  tool_call_id?: string
  [key: string]: unknown
}

export type LlmTool = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } }

export type LlmProvider = {
  name: string
  complete(messages: LlmMessage[], tools: LlmTool[]): Promise<LlmMessage>
}

export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number | null,
  ) {
    super(`${provider} ตอบไม่สำเร็จ (${status ?? "network"})`)
  }
}

const REQUEST_TIMEOUT_MS = 30_000

function openAiCompatible(name: string, url: string, apiKey: string, model: string): LlmProvider {
  return {
    name,
    async complete(messages, tools) {
      let response: Response
      try {
        response = await fetch(url, {
          method: "POST",
          headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
          body: JSON.stringify({ model, messages, ...(tools.length ? { tools } : {}) }),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
      } catch {
        throw new ProviderError(name, null)
      }
      if (!response.ok) throw new ProviderError(name, response.status)
      const body = (await response.json().catch(() => null)) as { choices?: { message?: LlmMessage }[] } | null
      const message = body?.choices?.[0]?.message
      if (!message) throw new ProviderError(name, response.status)
      return message
    },
  }
}

/// ตัวจำลองสำหรับ dev/เทส — เลือก tool จากคำในคำถาม แล้วตอบด้วยผลของ tool ตรง ๆ
export const mockProvider: LlmProvider = {
  name: "mock",
  async complete(messages, tools) {
    const last = messages[messages.length - 1]
    if (last.role === "tool") return { role: "assistant", content: `[จำลอง] ${last.content}` }
    const question = last.content ?? ""
    const has = (name: string) => tools.some((t) => t.function.name === name)
    const call = (name: string, args: object): LlmMessage => ({
      role: "assistant",
      content: null,
      tool_calls: [{ id: "mock-call", type: "function", function: { name, arguments: JSON.stringify(args) } }],
    })
    if (question.includes("สรุป") && has("daily_summary")) return call("daily_summary", {})
    if (has("guide_read")) return call("guide_read", { sectionId: "closing" })
    return { role: "assistant", content: "[จำลอง] ไม่มีเครื่องมือที่ใช้ได้" }
  },
}

/// เรียงตามลำดับที่จะลอง: Gemini ก่อน แล้ว Groq, Cloudflare เป็นสำรอง
export function getProviders(): LlmProvider[] {
  if (isMockAi()) return [mockProvider]
  const providers: LlmProvider[] = []
  if (process.env.GEMINI_API_KEY) {
    providers.push(
      openAiCompatible(
        "gemini",
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        process.env.GEMINI_API_KEY,
        process.env.AI_GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
      ),
    )
  }
  if (process.env.GROQ_API_KEY) {
    providers.push(
      openAiCompatible(
        "groq",
        "https://api.groq.com/openai/v1/chat/completions",
        process.env.GROQ_API_KEY,
        process.env.AI_GROQ_MODEL || DEFAULT_GROQ_MODEL,
      ),
    )
  }
  if (isCloudflareConfigured()) {
    providers.push(
      openAiCompatible(
        "cloudflare",
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(process.env.CLOUDFLARE_ACCOUNT_ID as string)}/ai/v1/chat/completions`,
        process.env.CLOUDFLARE_API_KEY as string,
        process.env.AI_CLOUDFLARE_MODEL || DEFAULT_CLOUDFLARE_MODEL,
      ),
    )
  }
  return providers
}
