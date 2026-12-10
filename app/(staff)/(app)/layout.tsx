import { redirect } from "next/navigation"
import { getSession, resolveStoreContext } from "@/lib/session"
import { prisma } from "@/lib/prisma"
import { countSpaQueueActions, getLowStockCount, getPendingNotificationCount, getStoreSettings } from "@/lib/queries"
import { getCurrentPermissions, type ResourceKey } from "@/lib/permissions"
import { Sidebar } from "@/components/sidebar"
import { Topbar } from "@/components/topbar"
import { MobileNavBackdrop } from "@/components/mobile-nav"
import { PlanExpiryBanner } from "@/components/plan-expiry-banner"
import { AssistantWidget } from "@/components/assistant-widget"
import { assistantSuggestions } from "@/lib/ai/suggestions"

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // ร้านที่ทำงานอยู่ (Phase 13) — ไม่มีร้าน/ร้านถูกระงับ ยัง render shell ได้ (badge เป็น 0, เมนูว่าง)
  // เพื่อให้หน้า /no-store และ /settings แสดงในกรอบเดียวกัน · ผู้ใช้ที่อยู่หลายร้านไม่ต้องมีหน้าเลือกร้าน —
  // ตกไปใช้ร้านแรกโดยอัตโนมัติแล้วสลับผ่านตัวสลับร้านใน topbar (ไม่มีทางได้ร้านที่ไม่ได้เป็นสมาชิก) · หน้าที่ต้องมีร้าน
  // จะเด้งไป /no-store เองผ่าน requirePageAccess()/requireStorePage()
  const result = await resolveStoreContext()
  if (!result.ok && result.reason === "UNAUTHENTICATED") redirect("/login")
  const context = result.ok ? result.context : null
  const memberships = result.ok ? result.context.memberships : result.memberships

  const [lowStockCount, pendingNotificationCount, permissions, settings, spaQueueCount] = context
    ? await Promise.all([
        getLowStockCount(context.storeId),
        getPendingNotificationCount(context.storeId),
        getCurrentPermissions(),
        // ตัวเลือกร้านนวด (Phase 20) — คุมว่ากลุ่มเมนู "ร้านนวด" โผล่ไหม
        getStoreSettings(context.storeId),
        // badge ของเมนู "คิวนวด" (2026-10-08) — ร้านที่ไม่ได้เปิดร้านนวดไม่มีแถว booking ค่าจึงเป็น 0
        countSpaQueueActions(context.storeId),
      ])
    : [0, 0, null, null, 0]

  const user = context?.user ?? (await requireUserSummary())
  // โมดูลคลังที่ผู้ดูแลแพลตฟอร์มปิดไว้ (2026-09-30) — ไม่มีป้าย/badge สินค้าใกล้หมด
  const inventoryOn = settings?.modules.inventory ?? true
  const shownLowStock = inventoryOn ? lowStockCount : 0

  // เมนูที่ไม่มีสิทธิ์ VIEW ต้องหายไปจาก Sidebar (§4) — อ่านจาก DB ทุกคำขอ ไม่ cache ข้ามคำขอ
  // จึงมีผลทันทีในคำขอถัดไปหลังผู้ดูแลเปลี่ยนบทบาทให้
  const viewableResources = (Object.keys(permissions?.granted ?? {}) as ResourceKey[]).filter((key) =>
    permissions?.granted[key]?.includes("VIEW"),
  )

  return (
    <div className="app-shell">
      {/* ฉากหลัง + ปิดลิ้นชักอัตโนมัติเมื่อเปลี่ยนหน้า — โผล่เฉพาะจอเล็ก (CSS) */}
      <MobileNavBackdrop />
      <Sidebar
        lowStockCount={shownLowStock}
        pendingNotificationCount={pendingNotificationCount}
        spaQueueCount={spaQueueCount}
        viewableResources={viewableResources}
        isPlatformAdmin={user.isPlatformAdmin}
        isOwner={context?.role === "OWNER"}
        spaEnabled={settings?.spaEnabled ?? false}
        inventoryEnabled={inventoryOn}
      />
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <Topbar
          user={{ name: user.name, email: user.email }}
          lowStockCount={shownLowStock}
          showStockStatus={inventoryOn}
          pendingNotificationCount={pendingNotificationCount}
          activeStoreId={context?.storeId ?? null}
          // ร้านที่เจ้าของปิดไว้ไม่อยู่ในตัวสลับร้าน — เปิดกลับได้ที่ /no-store (2026-09-30)
          stores={memberships
            .filter((m) => m.status !== "CLOSED")
            .map((m) => ({ storeId: m.storeId, name: m.name, role: m.role, status: m.status as "ACTIVE" | "SUSPENDED", brandId: m.brandId, brandName: m.brandName }))}
        />
        <main className="content">
          {/* เตือนแพ็กเกจ 7/3/1 วัน + หมดอายุ (Phase 14b) — คำนวณสด ไม่ต้องกดรับทราบ */}
          {context ? <PlanExpiryBanner expiresAt={context.plan.expiresAt} isOwner={context.role === "OWNER"} /> : null}
          {children}
        </main>
      </div>
      {/* ผู้ช่วย AI (Phase 22) — granted ตัดสิทธิ์นี้ออกแล้วเมื่อร้านไม่ได้เปิดหรือไม่มี key · ด่านจริงอยู่ที่ API
          key = สลับร้าน/ผู้ใช้แล้วประวัติแชตถูกล้าง */}
      {permissions?.granted.AI_ASSISTANT?.includes("VIEW") ? (
        <AssistantWidget
          key={`${permissions.storeId}:${permissions.id}`}
          storeId={permissions.storeId}
          suggestions={assistantSuggestions(permissions.granted)}
        />
      ) : null}
    </div>
  )
}

/// ชื่อ/อีเมล/สถานะผู้ดูแลแพลตฟอร์มสำหรับ shell เมื่อผู้ใช้ยังไม่มีร้าน — resolveStoreContext() ไม่คืน user ในกรณีนั้น
/// (ผู้ดูแลแพลตฟอร์มมักไม่ได้อยู่ในร้านใดเลย จึงต้องอ่าน isPlatformAdmin จาก DB ที่นี่ ไม่ใช่จาก session)
async function requireUserSummary() {
  const session = await getSession()
  if (!session?.user) redirect("/login")
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, isPlatformAdmin: true },
  })
  if (!user) redirect("/login")
  return user
}
