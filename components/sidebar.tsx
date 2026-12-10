"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { MobileNavClose } from "@/components/mobile-nav"
import { Copyright } from "@/components/copyright"
import {
  IconDashboard,
  IconProduct,
  IconStockIn,
  IconStockOut,
  IconReports,
  IconUsers,
  IconSettings,
  IconPos,
  IconReceipt,
  IconCalculator,
  IconCategory,
  IconTable,
  IconBell,
  IconKitchen,
  IconQr,
  IconStore,
  IconLock,
  IconShield,
  IconCard,
  IconMenu,
  IconBrand,
  IconTherapist,
  IconCalendar,
  IconStockAdjust,
  IconDocument,
  IconReorder,
  IconHelp,
  IconAssistant,
} from "@/components/icons"
import type { ResourceKey } from "@/lib/permissions"

/// resource = ตัวคุมสิทธิ์ VIEW ของเมนูนั้น (§4) · ไม่ระบุ = เมนูที่ทุกคนที่ล็อกอินเห็นได้ (ตั้งค่าโปรไฟล์ตัวเอง)
/// Phase 16: หน้าของ MJD Mobile Order อยู่ในชุด resource แล้ว (MO_*) · ตั้งค่าร้านเป็นของเจ้าของร้าน
type NavItem = {
  href: string
  label: string
  Icon: typeof IconDashboard
  badge?: "lowStock" | "pending" | "spaQueue"
  resource?: ResourceKey
  /// เมนูของผู้ดูแลแพลตฟอร์ม (Phase 14a) — คนละแกนกับ resource ของร้าน เห็นเฉพาะ User.isPlatformAdmin
  platformAdmin?: true
  /// เมนูของเจ้าของร้าน (Phase 14b) — StoreMember.role = OWNER เท่านั้น
  ownerOnly?: true
  /// เมนูของร้านนวด (Phase 20) — โผล่เมื่อร้านเปิด StoreSettings.spaEnabled (ยังต้องมีสิทธิ์ VIEW ของ resource ด้วย)
  spaOnly?: true
  /// ต้องมีโมดูลคลังด้วย (2026-09-30) — รายงานสต็อกผูก resource REPORTS จึงต้องเช็คโมดูลแยก (ด่านจริงอยู่ที่ตัวหน้า)
  inventoryOnly?: true
  /// ชื่อเมนูเมื่อร้านเปิดตัวเลือกร้านนวด (2026-09-23 เจ้าของสั่ง) — หน้าเดียวกันดูแลทั้งอาหารและสปา
  spaLabel?: string
}

const GROUPS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/", label: "ภาพรวม", Icon: IconDashboard, resource: "DASHBOARD" },
      // Phase 22 — โผล่เฉพาะร้านที่เปิดผู้ช่วย AI และบทบาทมีสิทธิ์
      { href: "/assistant", label: "น้อง Berry ผู้ช่วย AI", Icon: IconAssistant, resource: "AI_ASSISTANT" },
      // Phase 21 (เจ้าของสั่ง 2026-09-28): ปิดเมนู POS หน้าร้าน — ขายสินค้าในสต็อกที่ "ขายอาหาร" แทน · /pos redirect ไปที่นั่น
      { href: "/pos/history", label: "ประวัติการขาย", Icon: IconReceipt, resource: "POS_HISTORY" },
      { href: "/pos/closing", label: "ปิดยอดประจำวัน", Icon: IconCalculator, resource: "POS_CLOSING" },
    ],
  },
  {
    title: "MJD Mobile Order",
    items: [
      { href: "/mobile-order/pos", label: "ขายอาหาร", spaLabel: "ขายอาหาร/ร้านสปา", Icon: IconPos, resource: "MO_POS" },
      { href: "/mobile-order/tables", label: "ผังโต๊ะ", spaLabel: "ผังโต๊ะอาหาร", Icon: IconTable, resource: "MO_TABLES" },
      { href: "/mobile-order/notifications", label: "การแจ้งเตือน", Icon: IconBell, badge: "pending", resource: "MO_NOTIFICATIONS" },
      { href: "/mobile-order/kitchen", label: "หน้าจอครัว (KDS)", Icon: IconKitchen, resource: "MO_KITCHEN" },
      { href: "/mobile-order/menu", label: "จัดการเมนูอาหาร", spaLabel: "จัดการเมนูอาหาร/ร้านสปา", Icon: IconMenu, resource: "MO_MENU" },
      { href: "/mobile-order/tables/manage", label: "จัดการโต๊ะ", Icon: IconTable, resource: "MO_SETUP" },
      { href: "/mobile-order/qr-codes", label: "จัดการ QR Code", Icon: IconQr, resource: "MO_SETUP" },
      { href: "/mobile-order/settings", label: "ตั้งค่าร้าน", Icon: IconStore, ownerOnly: true },
    ],
  },
  {
    title: "ร้านนวด",
    items: [
      { href: "/spa/therapists", label: "พนักงานนวด", Icon: IconTherapist, resource: "SPA_THERAPISTS", spaOnly: true },
      { href: "/spa/shifts", label: "ตารางกะ", Icon: IconCalendar, resource: "SPA_THERAPISTS", spaOnly: true },
      // ตารางจอง + กระดานห้องนวด รวมเป็นหน้าเดียว 3 แท็บ (2026-10-08 เจ้าของสั่ง) — /spa/board พาไปแท็บ "ตอนนี้"
      { href: "/spa/bookings", label: "คิวนวด", Icon: IconCalendar, badge: "spaQueue", resource: "SPA_BOOKINGS", spaOnly: true },
      { href: "/spa/reports", label: "รายงานพนักงานนวด", Icon: IconReports, resource: "SPA_THERAPISTS", spaOnly: true },
    ],
  },
  {
    title: "คลังสินค้า",
    items: [
      { href: "/products", label: "สินค้า", Icon: IconProduct, badge: "lowStock", resource: "PRODUCTS" },
      { href: "/categories", label: "หมวดหมู่สินค้า", Icon: IconCategory, resource: "CATEGORIES" },
      // Phase 21 — เอกสารคลัง Header/Detail แทนหน้ารับเข้า/เบิกจ่ายทีละรายการเดิม
      { href: "/stock/receipts", label: "ใบรับสินค้า", Icon: IconStockIn, resource: "STOCK_IN" },
      { href: "/stock/issues", label: "ใบเบิกสินค้า", Icon: IconStockOut, resource: "STOCK_OUT" },
      { href: "/stock/adjustments", label: "ปรับยอดสต็อก", Icon: IconStockAdjust, resource: "STOCK_ADJUST" },
      { href: "/reports", label: "รายงาน", Icon: IconReports, resource: "REPORTS" },
      { href: "/reports/stock-sales", label: "รายงานขายตัดสต็อก", Icon: IconDocument, resource: "REPORTS", inventoryOnly: true },
      { href: "/reports/reorder", label: "สินค้าต้องสั่งซื้อ", Icon: IconReorder, resource: "REPORTS", inventoryOnly: true },
    ],
  },
  {
    items: [
      { href: "/users", label: "ผู้ใช้งาน", Icon: IconUsers, resource: "USERS" },
      { href: "/roles", label: "บทบาทและสิทธิ์", Icon: IconLock, resource: "USERS" },
      { href: "/billing", label: "ค่าใช้งาน", Icon: IconCard, ownerOnly: true },
      { href: "/brand", label: "แบรนด์ / หลายสาขา", Icon: IconBrand, ownerOnly: true },
      { href: "/settings", label: "ตั้งค่า", Icon: IconSettings },
    ],
  },
  {
    title: "แพลตฟอร์ม",
    items: [
      { href: "/admin/stores", label: "ร้านค้าทั้งหมด", Icon: IconShield, platformAdmin: true },
      { href: "/admin/plans", label: "แพ็กเกจค่าใช้งาน", Icon: IconCard, platformAdmin: true },
      { href: "/admin/settings", label: "ตั้งค่าแพลตฟอร์ม", Icon: IconSettings, platformAdmin: true },
    ],
  },
]

/// href ที่มีเส้นทางลูก (เช่น /pos กับ /pos/history) ต้องเทียบแบบตรงตัว
/// ไม่งั้นเมนูแม่จะสว่างค้างตอนอยู่หน้าลูก
const EXACT_MATCH = new Set(["/", "/pos", "/admin/stores", "/brand", "/reports"])

export function Sidebar({
  lowStockCount,
  pendingNotificationCount = 0,
  spaQueueCount = 0,
  viewableResources,
  isPlatformAdmin = false,
  isOwner = false,
  spaEnabled = false,
  inventoryEnabled = true,
}: {
  lowStockCount: number
  pendingNotificationCount?: number
  /// คิวนวดที่ต้องจัดการตอนนี้ (2026-10-08) — badge ของเมนู "คิวนวด"
  spaQueueCount?: number
  /// resource ที่ผู้ใช้มีสิทธิ์ VIEW — layout คำนวณจาก DB ให้ทุกคำขอ
  viewableResources: ResourceKey[]
  isPlatformAdmin?: boolean
  isOwner?: boolean
  /// ร้านเปิดตัวเลือกร้านนวดไหม (Phase 20) — คุมกลุ่มเมนู "ร้านนวด"
  spaEnabled?: boolean
  /// ร้านได้โมดูลคลังสินค้าไหม (2026-09-30 · ผู้ดูแลแพลตฟอร์มตั้ง)
  inventoryEnabled?: boolean
}) {
  const pathname = usePathname()

  // เมนูที่ไม่ผูก resource แสดงเสมอ · ที่ผูกไว้ต้องมีสิทธิ์ VIEW ถึงจะเห็น (§4)
  // ซ่อนเมนูเป็นแค่ความสะดวก ด่านจริงคือ requirePageAccess() ที่ตัวหน้า
  const canView = (item: NavItem) => {
    if (item.platformAdmin) return isPlatformAdmin
    if (item.ownerOnly) return isOwner
    if (item.spaOnly && !spaEnabled) return false
    if (item.inventoryOnly && !inventoryEnabled) return false
    return !item.resource || viewableResources.includes(item.resource)
  }

  // กลุ่มที่ไม่เหลือเมนูเลยต้องหายไปทั้งกลุ่ม ไม่ใช่เหลือหัวข้อลอย ๆ
  const visibleGroups = GROUPS.map((group) => ({ group, items: group.items.filter(canView) })).filter(
    ({ items }) => items.length > 0,
  )

  function badgeCount(item: NavItem): number {
    if (item.badge === "lowStock") return lowStockCount
    if (item.badge === "pending") return pendingNotificationCount
    if (item.badge === "spaQueue") return spaQueueCount
    return 0
  }

  return (
    <aside className="sidebar">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
      <Link href="/" className="row" style={{ gap: 10, padding: "4px 12px 16px" }}>
        <span
          aria-hidden
          style={{
            width: 34,
            height: 34,
            borderRadius: 9,
            background: "var(--brand)",
            color: "var(--brand-ink)",
            display: "grid",
            placeItems: "center",
            fontWeight: 700,
            fontSize: 15,
          }}
        >
          MJD
        </span>
        <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.25 }}>
          <span style={{ fontWeight: 600, color: "var(--ink)" }}>Mobile Order</span>
          <span className="t-caption">ระบบหลังร้าน</span>
        </span>
      </Link>
      <MobileNavClose />
      </div>

      <nav style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {visibleGroups.map(({ group, items }, index) => (
          <div key={group.title ?? `group-${index}`} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {group.title ? (
              <span className="t-eyebrow" style={{ padding: "4px 12px" }}>
                {group.title}
              </span>
            ) : null}

            {items.map(({ href, label: baseLabel, spaLabel, Icon, badge }) => {
              const label = spaEnabled && spaLabel ? spaLabel : baseLabel
              const active = EXACT_MATCH.has(href) ? pathname === href : pathname.startsWith(href)
              const count = badgeCount({ href, label, Icon, badge })
              return (
                <Link key={href} href={href} className="nav-item" data-active={active}>
                  <Icon size={18} aria-hidden />
                  <span>{label}</span>
                  {count > 0 ? (
                    <span
                      className={`chip ${badge === "pending" ? "chip-danger" : "chip-danger"} num`}
                      style={{ marginLeft: "auto", height: 22 }}
                    >
                      {count}
                    </span>
                  ) : null}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* คู่มือ (/guide) เปิดได้เฉพาะคนที่ล็อกอิน (2026-10-05) — ลิงก์มีแค่ที่นี่กับเมนูผู้ใช้ · เปิดแท็บใหม่ จะได้ไม่ทิ้งงานที่ทำค้างอยู่ */}
      <a href="/guide" target="_blank" rel="noopener" className="nav-item" style={{ marginTop: 14 }}>
        <IconHelp size={18} aria-hidden />
        <span>คู่มือการใช้งาน</span>
      </a>

      <Copyright />
    </aside>
  )
}
