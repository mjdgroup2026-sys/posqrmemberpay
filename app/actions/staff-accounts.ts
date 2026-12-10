"use server"

import { revalidatePath } from "next/cache"
import { forStore } from "@/lib/db"
// ค้น/สร้างตาราง user (ไม่มี storeId) และ session/account — ข้ามร้านโดยธรรมชาติ · จำกัดสิทธิ์ด้วย managedByStoreId ในแต่ละ action
// eslint-disable-next-line no-restricted-imports
import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { staffEmail } from "@/lib/staff-account"
import { requireOwner, storeErrorMessage, type StoreContext } from "@/lib/session"
import {
  createStaffAccountSchema,
  firstIssueMessage,
  resetStaffPasswordSchema,
  zodToFieldErrors,
} from "@/lib/validation"
import type { ActionResult } from "@/lib/types"

/// บัญชีพนักงานที่เจ้าของร้านสร้างให้เอง — username + รหัสผ่าน ไม่ต้องส่งอีเมลเชิญ
///
/// ยืนยันอีเมลใช้เฉพาะเจ้าของที่สมัครเองผ่าน /register · บัญชีที่สร้างตรงนี้ตั้ง emailVerified = true
/// (อีเมลเป็นค่าสังเคราะห์ `<username>@staff.invalid` ดู lib/staff-account.ts)
///
/// ⚠️ สร้างผ่าน internalAdapter ของ Better Auth เท่านั้น (กับดักเดิม: ห้าม insert ตาราง account เอง)
/// รีเซ็ตรหัสผ่าน/ปิดบัญชีทำได้เฉพาะบัญชีที่ร้านนี้สร้าง (User.managedByStoreId = ร้านนี้) —
/// พนักงานที่มีบัญชีของตัวเอง (สมัครเอง/ตอบรับคำเชิญ) เจ้าของร้านแตะรหัสผ่านไม่ได้

function revalidateStaffPages() {
  revalidatePath("/users")
  revalidatePath("/", "layout")
}

export async function createStaffAccount(formData: FormData): Promise<ActionResult> {
  let ctx: StoreContext
  try {
    ctx = await requireOwner()
  } catch (error) {
    return { ok: false, error: storeErrorMessage(error) }
  }
  const db = forStore(ctx.storeId)

  const parsed = createStaffAccountSchema.safeParse({
    name: formData.get("name"),
    username: formData.get("username"),
    password: formData.get("password"),
    roleId: formData.get("roleId"),
  })
  if (!parsed.success) {
    return { ok: false, error: firstIssueMessage(parsed.error), fieldErrors: zodToFieldErrors(parsed.error) }
  }
  const { name, username, password, roleId } = parsed.data

  // roleId มาจากฟอร์ม — ต้องเป็นบทบาทของร้านนี้ (forStore กรอง storeId ให้ findUnique)
  if (roleId) {
    const role = await db.role.findUnique({ where: { id: roleId }, select: { id: true } })
    if (!role) return { ok: false, error: "ไม่พบบทบาทที่เลือก", fieldErrors: { roleId: "ไม่พบบทบาทที่เลือก" } }
  }

  const email = staffEmail(username)
  const taken = await prisma.user.findFirst({
    where: { OR: [{ username }, { email }] },
    select: { id: true },
  })
  if (taken) {
    return { ok: false, error: "ชื่อผู้ใช้นี้ถูกใช้แล้ว กรุณาเลือกชื่ออื่น", fieldErrors: { username: "ชื่อผู้ใช้นี้ถูกใช้แล้ว" } }
  }

  const authCtx = await auth.$context
  let userId: string | null = null
  try {
    const user = await authCtx.internalAdapter.createUser(
      { email, name, emailVerified: true, username, displayUsername: username, managedByStoreId: ctx.storeId },
      { method: "email-password" },
    )
    userId = user.id
    await authCtx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      // createLocalAccountIssuer("credential") ของ @better-auth/core คืนค่านี้ตรง ๆ
      issuer: "local:credential",
      accountId: user.id,
      password: await authCtx.password.hash(password),
    })
    await db.storeMember.create({
      data: { userId: user.id, storeId: ctx.storeId, role: "STAFF", roleId },
    })
  } catch {
    // สร้างไม่ครบ (รวมกรณีชื่อผู้ใช้ชนกันพร้อมกันที่ unique index) → เก็บกวาดไม่ให้เหลือบัญชีครึ่งเดียว
    if (userId) await authCtx.internalAdapter.deleteUser(userId).catch(() => undefined)
    return { ok: false, error: "สร้างบัญชีพนักงานไม่สำเร็จ ชื่อผู้ใช้อาจซ้ำ กรุณาลองใหม่อีกครั้ง" }
  }

  revalidateStaffPages()
  return { ok: true, message: `สร้างบัญชี ${username} แล้ว — พนักงานเข้าสู่ระบบด้วยชื่อผู้ใช้นี้ได้ทันที` }
}

/// รีเซ็ตรหัสผ่านพนักงานที่ร้านนี้สร้างให้ — พนักงานไม่มีอีเมลจริงให้ใช้ "ลืมรหัสผ่าน" · ออกจากระบบทุกเครื่องทันที
export async function resetStaffPassword(formData: FormData): Promise<ActionResult> {
  let ctx: StoreContext
  try {
    ctx = await requireOwner()
  } catch (error) {
    return { ok: false, error: storeErrorMessage(error) }
  }
  const db = forStore(ctx.storeId)

  const parsed = resetStaffPasswordSchema.safeParse({
    userId: formData.get("userId"),
    password: formData.get("password"),
  })
  if (!parsed.success) {
    return { ok: false, error: firstIssueMessage(parsed.error), fieldErrors: zodToFieldErrors(parsed.error) }
  }
  const { userId, password } = parsed.data

  const member = await db.storeMember.findFirst({ where: { userId }, select: { id: true } })
  const managed = member
    ? await prisma.user.findFirst({ where: { id: userId, managedByStoreId: ctx.storeId }, select: { id: true } })
    : null
  if (!member || !managed) {
    return { ok: false, error: "รีเซ็ตรหัสผ่านได้เฉพาะบัญชีพนักงานที่ร้านนี้สร้างให้ (บัญชีอื่นให้พนักงานใช้ \"ลืมรหัสผ่าน\" เอง)" }
  }

  const authCtx = await auth.$context
  await authCtx.internalAdapter.updatePassword(userId, await authCtx.password.hash(password))
  await prisma.session.deleteMany({ where: { userId } })

  revalidateStaffPages()
  return { ok: true, message: "ตั้งรหัสผ่านใหม่แล้ว — พนักงานถูกออกจากระบบทุกเครื่อง ต้องเข้าสู่ระบบด้วยรหัสผ่านใหม่" }
}
