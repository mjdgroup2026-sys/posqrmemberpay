/// บัญชีพนักงานที่เจ้าของร้านสร้างให้เอง (username + รหัสผ่าน) — ค่าคงที่ที่ใช้ร่วมกันหลายจุด
///
/// ตาราง user บังคับ email unique จึงใช้อีเมลสังเคราะห์ `<username>@staff.invalid` (โดเมน .invalid ตาม RFC 2606
/// ส่งเมลไม่ได้จริง) · สมัครเองด้วยโดเมนนี้ถูกปฏิเสธที่ lib/auth.ts · หน้าจอแสดง username แทนอีเมลเสมอ
export const STAFF_EMAIL_DOMAIN = "staff.invalid"

export function staffEmail(username: string): string {
  return `${username.toLowerCase()}@${STAFF_EMAIL_DOMAIN}`
}

export function isStaffEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${STAFF_EMAIL_DOMAIN}`)
}
