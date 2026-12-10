import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import type { ActionResult } from "@/lib/types"
import {
  addTestMember,
  disconnectTestDb,
  ensureTestStore,
  ensureTestUser,
  isTestDbReachable,
  OTHER_STORE_ID,
  resetDb,
  testPrisma,
  TEST_STORE_ID,
} from "../helpers/db"
import { makeFormData } from "../helpers/form"
import { setActiveTestStore, setTestUser } from "../helpers/session-mock"

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
  cookies: vi.fn(async () => ({ get: () => undefined, set: vi.fn(), delete: vi.fn() })),
}))
vi.mock("@/lib/session", async () => (await import("../helpers/session-mock")).sessionMockModule())

const dbReady = await isTestDbReachable()

/// บัญชีพนักงาน username + รหัสผ่านที่เจ้าของร้านสร้างให้ (ไม่ต้องส่งอีเมลเชิญ · ไม่ต้องยืนยันอีเมล)
describe.skipIf(!dbReady)("บัญชีพนักงานแบบชื่อผู้ใช้", () => {
  let createStaffAccount: (formData: FormData) => Promise<ActionResult>
  let resetStaffPassword: (formData: FormData) => Promise<ActionResult>
  let removeStoreMember: (formData: FormData) => Promise<ActionResult>
  let auth: typeof import("@/lib/auth").auth

  beforeAll(async () => {
    const actions = await import("@/app/actions/staff-accounts")
    createStaffAccount = actions.createStaffAccount
    resetStaffPassword = actions.resetStaffPassword
    removeStoreMember = (await import("@/app/actions/store-members")).removeStoreMember
    auth = (await import("@/lib/auth")).auth
  })

  /// resetDb() ไม่ลบตาราง user — บัญชีที่เทสนี้สร้าง (username unique ทั้งระบบ) ต้องเก็บกวาดเอง ไม่งั้นรอบถัดไปชนกัน
  async function cleanupStaffUsers() {
    const db = testPrisma()
    const ids = (await db.user.findMany({ where: { OR: [{ username: { not: null } }, { id: { in: ["owner-b", "self-registered", "own-account", "waiter"] } }] }, select: { id: true } })).map((u) => u.id)
    if (ids.length === 0) return
    await db.session.deleteMany({ where: { userId: { in: ids } } })
    await db.account.deleteMany({ where: { userId: { in: ids } } })
    await db.storeMember.deleteMany({ where: { userId: { in: ids } } })
    await db.user.deleteMany({ where: { id: { in: ids } } })
  }

  beforeEach(async () => {
    await resetDb()
    await cleanupStaffUsers()
    await ensureTestUser("owner", "เจ้าของร้าน", { storeId: TEST_STORE_ID, role: "OWNER" })
    setTestUser("owner")
    setActiveTestStore(TEST_STORE_ID)
  })

  afterAll(async () => {
    await cleanupStaffUsers()
    await disconnectTestDb()
  })

  async function signIn(username: string, password: string) {
    try {
      const res = await auth.api.signInUsername({ body: { username, password } })
      return { ok: true as const, token: res?.token ?? null }
    } catch {
      return { ok: false as const, token: null }
    }
  }

  async function createRole(storeId = TEST_STORE_ID, name = "แคชเชียร์ทดสอบ") {
    return testPrisma().role.create({ data: { storeId, name } })
  }

  it("เจ้าของสร้างบัญชีแล้วพนักงานล็อกอินด้วย username ได้ทันที โดยไม่ต้องยืนยันอีเมล", async () => {
    const role = await createRole()
    const result = await createStaffAccount(
      makeFormData({ name: "สมชาย", username: "Somchai.01", password: "password123", roleId: role.id }),
    )
    expect(result.ok).toBe(true)

    const user = await testPrisma().user.findUniqueOrThrow({ where: { username: "somchai.01" } })
    expect(user).toMatchObject({
      name: "สมชาย",
      email: "somchai.01@staff.invalid",
      emailVerified: true,
      managedByStoreId: TEST_STORE_ID,
    })
    const member = await testPrisma().storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: user.id, storeId: TEST_STORE_ID } },
    })
    expect(member).toMatchObject({ role: "STAFF", roleId: role.id })

    // ล็อกอินจริงผ่าน Better Auth (ตัวพิมพ์ใหญ่เล็กไม่สำคัญ) · รหัสผิดต้องไม่ผ่าน
    expect((await signIn("somchai.01", "password123")).ok).toBe(true)
    expect((await signIn("SOMCHAI.01", "password123")).ok).toBe(true)
    expect((await signIn("somchai.01", "wrong-password")).ok).toBe(false)
  })

  it("ไม่กำหนดบทบาท = roleId ว่าง · username ซ้ำถูกปฏิเสธ (รวมซ้ำกับร้านอื่น)", async () => {
    expect((await createStaffAccount(makeFormData({ name: "ก", username: "staff.one", password: "password123", roleId: "" }))).ok).toBe(true)
    const member = await testPrisma().storeMember.findFirstOrThrow({ where: { user: { username: "staff.one" } } })
    expect(member.roleId).toBeNull()

    const dup = await createStaffAccount(makeFormData({ name: "ข", username: "STAFF.ONE", password: "password123" }))
    expect(dup).toMatchObject({ ok: false, fieldErrors: { username: "ชื่อผู้ใช้นี้ถูกใช้แล้ว" } })

    await ensureTestStore({ id: OTHER_STORE_ID, slug: "test-b", name: "ร้าน B" })
    await ensureTestUser("owner-b", "เจ้าของ B", { storeId: OTHER_STORE_ID, role: "OWNER" })
    setTestUser("owner-b")
    setActiveTestStore(OTHER_STORE_ID)
    const cross = await createStaffAccount(makeFormData({ name: "ค", username: "staff.one", password: "password123" }))
    expect(cross.ok).toBe(false)
    expect(await testPrisma().user.count({ where: { username: "staff.one" } })).toBe(1)
  })

  it("ตรวจรูปแบบ: username/รหัสผ่านสั้นไป ตัวอักษรต้องห้าม · roleId ของร้านอื่นถูกปฏิเสธและไม่สร้างบัญชี", async () => {
    for (const bad of [
      { username: "ab", password: "password123" },
      { username: "has space", password: "password123" },
      { username: "ไทย.user", password: "password123" },
      { username: "valid.name", password: "short" },
    ]) {
      expect((await createStaffAccount(makeFormData({ name: "ทดสอบ", ...bad }))).ok).toBe(false)
    }

    await ensureTestStore({ id: OTHER_STORE_ID, slug: "test-b", name: "ร้าน B" })
    const foreignRole = await createRole(OTHER_STORE_ID, "บทบาทร้าน B")
    const result = await createStaffAccount(
      makeFormData({ name: "ทดสอบ", username: "valid.name", password: "password123", roleId: foreignRole.id }),
    )
    expect(result.ok).toBe(false)
    expect(await testPrisma().user.count({ where: { username: "valid.name" } })).toBe(0)
  })

  it("พนักงาน (STAFF) สร้างบัญชีให้คนอื่นไม่ได้", async () => {
    await ensureTestUser("waiter", "พนักงาน", { storeId: TEST_STORE_ID, role: "STAFF" })
    setTestUser("waiter")
    const result = await createStaffAccount(makeFormData({ name: "ทดสอบ", username: "sneaky", password: "password123" }))
    expect(result.ok).toBe(false)
    expect(await testPrisma().user.count({ where: { username: "sneaky" } })).toBe(0)
  })

  it("รีเซ็ตรหัสผ่าน: เปลี่ยนรหัส + ออกจากระบบทุกเครื่อง · ใช้ได้เฉพาะบัญชีที่ร้านนี้สร้าง", async () => {
    await createStaffAccount(makeFormData({ name: "สมหญิง", username: "somying", password: "password123" }))
    const staff = await testPrisma().user.findUniqueOrThrow({ where: { username: "somying" } })
    await testPrisma().session.create({
      data: { id: "sess-1", token: "tok-1", userId: staff.id, expiresAt: new Date(Date.now() + 3_600_000) },
    })

    const reset = await resetStaffPassword(makeFormData({ userId: staff.id, password: "newpassword456" }))
    expect(reset.ok).toBe(true)
    expect(await testPrisma().session.count({ where: { userId: staff.id } })).toBe(0)
    expect((await signIn("somying", "password123")).ok).toBe(false)
    expect((await signIn("somying", "newpassword456")).ok).toBe(true)

    // บัญชีที่ไม่ได้ร้านนี้สร้าง (เช่น พนักงานที่สมัครเอง/ตอบรับคำเชิญ) รีเซ็ตให้ไม่ได้ แม้อยู่ในร้านเดียวกัน
    await ensureTestUser("self-registered", "สมัครเอง", { storeId: TEST_STORE_ID, role: "STAFF" })
    const denied = await resetStaffPassword(makeFormData({ userId: "self-registered", password: "newpassword456" }))
    expect(denied.ok).toBe(false)

    // บัญชีที่ร้าน A สร้าง รีเซ็ตจากร้าน B ไม่ได้ (แม้รู้ id)
    await ensureTestStore({ id: OTHER_STORE_ID, slug: "test-b", name: "ร้าน B" })
    await ensureTestUser("owner-b", "เจ้าของ B", { storeId: OTHER_STORE_ID, role: "OWNER" })
    setTestUser("owner-b")
    setActiveTestStore(OTHER_STORE_ID)
    expect((await resetStaffPassword(makeFormData({ userId: staff.id, password: "hijacked-pass1" }))).ok).toBe(false)
    expect((await signIn("somying", "hijacked-pass1")).ok).toBe(false)
  })

  it("ถอดพนักงานที่ร้านสร้างให้ = ปิดบัญชี (ล็อกอินไม่ได้ + session หาย) แต่แถวผู้ใช้ยังอยู่ให้บิลเก่าอ้างชื่อ", async () => {
    await createStaffAccount(makeFormData({ name: "สมศักดิ์", username: "somsak", password: "password123" }))
    const staff = await testPrisma().user.findUniqueOrThrow({ where: { username: "somsak" } })
    await testPrisma().session.create({
      data: { id: "sess-2", token: "tok-2", userId: staff.id, expiresAt: new Date(Date.now() + 3_600_000) },
    })

    expect((await removeStoreMember(makeFormData({ userId: staff.id }))).ok).toBe(true)
    expect(await testPrisma().storeMember.count({ where: { userId: staff.id } })).toBe(0)
    expect(await testPrisma().session.count({ where: { userId: staff.id } })).toBe(0)
    expect(await testPrisma().account.count({ where: { userId: staff.id } })).toBe(0)
    expect(await testPrisma().user.count({ where: { id: staff.id } })).toBe(1)
    expect((await signIn("somsak", "password123")).ok).toBe(false)
  })

  it("ถอดพนักงานที่มีบัญชีของตัวเอง (ไม่ใช่ที่ร้านสร้างให้) ไม่แตะรหัสผ่านของเขา", async () => {
    await ensureTestUser("own-account", "มีบัญชีเอง", { storeId: TEST_STORE_ID, role: "STAFF" })
    await addTestMember("own-account", TEST_STORE_ID, "STAFF")
    await testPrisma().session.create({
      data: { id: "sess-3", token: "tok-3", userId: "own-account", expiresAt: new Date(Date.now() + 3_600_000) },
    })
    expect((await removeStoreMember(makeFormData({ userId: "own-account" }))).ok).toBe(true)
    expect(await testPrisma().session.count({ where: { userId: "own-account" } })).toBe(1)
  })

  it("สมัครเองด้วยอีเมลโดเมน staff.invalid ถูกปฏิเสธ (กันแย่งชื่อผู้ใช้ผ่านช่องทางอีเมล)", async () => {
    const res = await auth.handler(
      new Request("http://localhost:3001/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3001" },
        body: JSON.stringify({ email: "grab@staff.invalid", password: "password123", name: "ผู้ไม่หวังดี" }),
      }),
    )
    expect(res.status).toBe(403)
    expect(await testPrisma().user.count({ where: { email: "grab@staff.invalid" } })).toBe(0)
  })
})
