/// การตั้งค่าผู้ช่วย AI จาก env (Phase 22) — ไฟล์นี้ไม่พึ่ง DB/request จึงให้ lib/permissions.ts เรียกได้
///
/// `AI_PROVIDER=mock` = ตัวจำลองสำหรับ dev/เทสเท่านั้น (บน production ถูกเพิกเฉย)

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
export const DEFAULT_CLOUDFLARE_MODEL = "@cf/openai/gpt-oss-120b"

export function isMockAi(): boolean {
  return process.env.AI_PROVIDER === "mock" && process.env.NODE_ENV !== "production"
}

/// Cloudflare Workers AI ต้องมีทั้ง API token และ Account ID
export function isCloudflareConfigured(): boolean {
  return Boolean(process.env.CLOUDFLARE_API_KEY && process.env.CLOUDFLARE_ACCOUNT_ID)
}

/// ไม่มี key เลย = ปิดทั้งฟีเจอร์ (เมนู หน้า และ API)
export function isAiConfigured(): boolean {
  return isMockAi() || Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY || isCloudflareConfigured())
}
