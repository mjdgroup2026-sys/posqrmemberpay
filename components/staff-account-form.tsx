"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { createStaffAccount } from "@/app/actions/staff-accounts"
import type { FieldErrors } from "@/lib/types"
import { IconSpinner, IconUserPlus } from "@/components/icons"
import { PasswordInput } from "@/components/password-input"

type RoleOption = { id: string; name: string }

/// เพิ่มพนักงานด้วยชื่อผู้ใช้ + รหัสผ่าน โดยไม่ต้องส่งอีเมลเชิญ — เฉพาะเจ้าของร้าน
/// action ฝั่ง server เป็นด่านจริง (requireOwner + เช็ก roleId เป็นของร้านนี้) — ฟอร์มนี้แค่ไม่ให้งง
export function StaffAccountForm({ roles }: { roles: RoleOption[] }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setPending(true)
    setFieldErrors({})
    try {
      const result = await createStaffAccount(new FormData(form))
      if (!result.ok) {
        toast.error(result.error)
        setFieldErrors(result.fieldErrors ?? {})
        return
      }
      toast.success(result.message)
      form.reset()
      router.refresh()
    } catch {
      toast.error("สร้างบัญชีไม่สำเร็จ กรุณาลองใหม่อีกครั้ง")
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="card-ui">
      <div className="panel-head">
        <h2 className="t-h2">เพิ่มพนักงานด้วยชื่อผู้ใช้และรหัสผ่าน</h2>
      </div>
      <div className="card-pad" style={{ paddingTop: 0 }}>
        <form onSubmit={submit} className="row" style={{ gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
          <div className="field" style={{ flex: "1 1 180px" }}>
            <label className="t-small" htmlFor="staff-name">
              ชื่อพนักงาน
            </label>
            <input id="staff-name" name="name" className="input" required maxLength={80} autoComplete="off" />
            {fieldErrors.name ? <span className="field-hint error">{fieldErrors.name}</span> : null}
          </div>
          <div className="field" style={{ flex: "1 1 160px" }}>
            <label className="t-small" htmlFor="staff-username">
              ชื่อผู้ใช้
            </label>
            <input
              id="staff-username"
              name="username"
              className="input"
              required
              minLength={3}
              maxLength={30}
              placeholder="เช่น somchai.01"
              autoComplete="off"
              autoCapitalize="none"
            />
            {fieldErrors.username ? <span className="field-hint error">{fieldErrors.username}</span> : null}
          </div>
          <div className="field" style={{ flex: "1 1 180px" }}>
            <label className="t-small" htmlFor="staff-password">
              รหัสผ่าน
            </label>
            <PasswordInput id="staff-password" name="password" required minLength={8} maxLength={128} autoComplete="new-password" />
            {fieldErrors.password ? <span className="field-hint error">{fieldErrors.password}</span> : null}
          </div>
          <div className="field" style={{ flex: "1 1 180px" }}>
            <label className="t-small" htmlFor="staff-role">
              ประเภทพนักงาน (บทบาท)
            </label>
            <select id="staff-role" name="roleId" className="select" defaultValue="">
              <option value="">ยังไม่กำหนด</option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
            {fieldErrors.roleId ? <span className="field-hint error">{fieldErrors.roleId}</span> : null}
          </div>
          <div className="field" style={{ flex: "0 0 auto", paddingTop: 22 }}>
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {pending ? <IconSpinner size={16} className="animate-spin" aria-hidden /> : <IconUserPlus size={16} aria-hidden />}
              เพิ่มพนักงาน
            </button>
          </div>
        </form>
        <p className="field-hint" style={{ marginTop: 6 }}>
          พนักงานเข้าสู่ระบบด้วยชื่อผู้ใช้ (a-z ตัวเลข _ .) และรหัสผ่านนี้ได้ทันที ไม่ต้องยืนยันอีเมล · ชื่อผู้ใช้ห้ามซ้ำกับร้านอื่น ·
          ต้องการประเภทพนักงานใหม่{" "}
          <Link href="/roles" style={{ color: "var(--brand)" }}>
            สร้างบทบาทที่นี่
          </Link>{" "}
          · ลืมรหัสผ่าน ให้เจ้าของร้านกด &quot;รีเซ็ตรหัสผ่าน&quot; ที่ตารางด้านล่าง
        </p>
      </div>
    </section>
  )
}
