import { betterAuth } from "better-auth"
import { createAuthMiddleware, APIError } from "better-auth/api"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { nextCookies } from "better-auth/next-js"
import { username } from "better-auth/plugins"
import { prisma } from "@/lib/prisma"
import { sendResetPasswordMail, sendVerificationMail } from "@/lib/mail"
import { isSignupAllowed, readSignupPolicy } from "@/lib/signup-allowlist"
import { resolveTrustedOrigins } from "@/lib/auth-origins"
import { findSignupConflict, SIGNUP_CONFLICT_MESSAGE } from "@/lib/signup-existing"
import { isStaffEmail } from "@/lib/staff-account"

/// Better Auth ตั้ง callbackURL ปลายทางเป็น "/" มาให้ — เปลี่ยนเป็น /verify-email เพื่อให้ผู้ใช้
/// เห็นผลลัพธ์การยืนยัน (สำเร็จ/ลิงก์หมดอายุ) แทนที่จะถูกโยนไปหน้าแรกแล้วเดาเอาเอง
function withVerifyCallback(rawUrl: string): string {
  try {
    const url = new URL(rawUrl)
    url.searchParams.set("callbackURL", "/verify-email")
    return url.toString()
  } catch {
    return rawUrl
  }
}

export const auth = betterAuth({
  trustedOrigins: resolveTrustedOrigins(process.env),
  advanced: {
    ipAddress: {
      // IP ของผู้ใช้สำหรับ rate limit (ล็อกอินได้ 3 ครั้ง/10 วิ ต่อ IP) — nginx ต่อท้าย X-Forwarded-For ด้วย
      // $proxy_add_x_forwarded_for ถ้าเบราว์เซอร์/proxy ของเครือข่ายส่ง header นี้มาเอง ค่าจะมีหลายตัว
      // ซึ่งค่าเริ่มต้นของ Better Auth อ่านไม่ออก → ทุกคนกลุ่มนี้ตกไป "ถังรวม" ถังเดียวทั้งระบบ
      // (ทดสอบจริงบน production 2026-09-23: ส่ง XFF ปลอมสองค่าต่างกัน โดน 429 ร่วมกัน)
      // · ตั้ง trustedProxies ให้ Better Auth ไล่จากขวาสุด = ค่าที่ nginx เติมจาก $remote_addr ซึ่งปลอมไม่ได้
      //   (127.0.0.1 ไม่เคยเป็นผู้ใช้จริง จึงมีไว้แค่เปิดโหมดไล่จากขวา)
      trustedProxies: ["127.0.0.1/32", "::1/128"],
    },
  },
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // เปิดสมัครเองได้ตามนโยบายใน lib/signup-allowlist.ts (hooks.before ด้านล่าง):
    //   SIGNUP_OPEN=true = ใครก็สมัครได้ (แพลตฟอร์ม Phase 14a) · ไม่ตั้ง = allowlist เดิม / ปิด
    //
    // ปลอดภัยแล้วตั้งแต่ Phase 13: ผู้สมัครใหม่ไม่มี StoreMember จึงเห็นได้แค่ /no-store → /onboarding
    // สร้างร้านเปล่าของตัวเอง ไม่ได้เป็นพนักงานของร้านใคร · ด่านที่ยังต้องมีคือ
    // requireEmailVerification — ต้องคุมอีเมลนั้นได้จริงถึงจะล็อกอิน/รับคำเชิญเข้าร้านได้
    disableSignUp: false,
    // ★ ต้องยืนยันอีเมลก่อนจึงล็อกอินได้ — ล็อกอินก่อนยืนยันได้ 403 code EMAIL_NOT_VERIFIED
    //   บัญชีที่ผู้ดูแลสร้างด้วย `pnpm db:create-user` ถูกตั้ง emailVerified = true มาแล้ว
    //   จึงล็อกอินได้ทันทีโดยไม่ต้องรออีเมล
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      // ส่งไม่สำเร็จต้องไม่ทำให้คำขอทั้งก้อนพัง — ผู้ใช้กดขอใหม่ได้ และ log ไว้ให้ตามได้
      const result = await sendResetPasswordMail(user.email, url)
      if (!result.ok) console.error("[mail] ส่งอีเมลตั้งรหัสผ่านใหม่ไม่สำเร็จ:", result.error)
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // ยืนยันแล้วยังต้องล็อกอินเองอีกครั้ง — ลิงก์ในอีเมลถูกส่งต่อ/แชร์ได้ ไม่ควรแลกเป็น session ทันที
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => {
      const result = await sendVerificationMail(user.email, withVerifyCallback(url))
      if (!result.ok) console.error("[mail] ส่งอีเมลยืนยันไม่สำเร็จ:", result.error)
    },
  },
  user: {
    additionalFields: {
      // ร้านที่สร้างบัญชีพนักงานนี้ให้ (app/actions/staff-accounts.ts) — input:false = ส่งมาตอนสมัครเองไม่ได้
      managedByStoreId: { type: "string", required: false, input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  hooks: {
    // ★ ด่านกันคนนอกสมัคร — ทำงานก่อนสร้าง user เสมอ ไม่ว่าคำขอจะมาจากหน้า /register
    //   หรือยิง POST /api/auth/sign-up/email ตรง ๆ · ห้ามพึ่งการซ่อนหน้าเว็บอย่างเดียว
    //   ด้วยเหตุผลเดียวกับกติกาข้อ 5 (Server Action ถูกเรียกตรงได้)
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-up/email") return

      const email = typeof ctx.body?.email === "string" ? ctx.body.email : ""
      // อีเมลสังเคราะห์ของบัญชีที่เจ้าของร้านสร้างให้ — สมัครเองไม่ได้ (กันแย่งชื่อผู้ใช้ผ่านช่องทางอีเมล)
      if (isStaffEmail(email)) {
        throw new APIError("FORBIDDEN", { code: "EMAIL_NOT_ALLOWED", message: "อีเมลนี้ใช้สมัครไม่ได้ กรุณาใช้อีเมลจริงของคุณ" })
      }
      if (!isSignupAllowed(email)) {
        // แยกข้อความตามสาเหตุ เพื่อให้ผู้ดูแลรู้ว่า "ลืมตั้ง env" ไม่ใช่ "ผู้ใช้กรอกผิด"
        const message = readSignupPolicy().unconfigured
          ? "ระบบยังไม่ได้เปิดรับสมัครสมาชิก กรุณาติดต่อผู้ดูแลระบบ"
          : "อีเมลนี้ไม่อยู่ในรายชื่อที่สมัครได้ กรุณาใช้อีเมลขององค์กร หรือติดต่อผู้ดูแลระบบ"
        throw new APIError("FORBIDDEN", { code: "EMAIL_NOT_ALLOWED", message })
      }

      // อีเมลซ้ำ — ต้องดักเองก่อนถึง Better Auth ที่ตอบสำเร็จหลอก ๆ (ดู lib/signup-existing.ts)
      const conflict = await findSignupConflict(email)
      if (conflict) {
        throw new APIError("UNPROCESSABLE_ENTITY", { code: conflict, message: SIGNUP_CONFLICT_MESSAGE[conflict] })
      }
    }),
  },
  // ต้องอยู่ท้ายสุดเสมอ — ทำให้ Server Action เซ็ต cookie ได้
  // username: ล็อกอินด้วยชื่อผู้ใช้ + รหัสผ่านได้ (พนักงานที่เจ้าของร้านสร้างให้ ไม่มีอีเมลจริง) · ค่าเริ่มต้น 3–30 ตัว a-z 0-9 _ .
  // บัญชีเหล่านี้ตั้ง emailVerified = true ตอนสร้าง จึงไม่ติด requireEmailVerification — ยืนยันอีเมลใช้เฉพาะเจ้าของที่สมัครเอง
  plugins: [username(), nextCookies()],
})
