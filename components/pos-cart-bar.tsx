"use client"

import { useEffect, useState } from "react"
import { IconPos } from "@/components/icons"
import { formatBaht } from "@/lib/format"

/// แถบตะกร้าติดขอบล่างบนจอเล็ก (≤ 900px — จอใหญ่ซ่อนด้วย CSS) ของจอขายอาหาร
/// จอเล็กตะกร้าอยู่ใต้เมนูทั้งหมด ต้องเลื่อนไกลกว่าจะส่งออร์เดอร์ · ซ่อนเองเมื่อตะกร้าขึ้นมาอยู่บนจอแล้ว
export function PosCartBar({ targetId, count, total }: { targetId: string; count: number; total: number }) {
  const [cartVisible, setCartVisible] = useState(false)

  useEffect(() => {
    const target = document.getElementById(targetId)
    if (!target || typeof IntersectionObserver === "undefined") return
    // นับว่า "เห็นแล้ว" เมื่อหัวตะกร้าพ้นขอบล่างขึ้นมาพอสมควร
    const observer = new IntersectionObserver(([entry]) => setCartVisible(entry.isIntersecting), {
      rootMargin: "0px 0px -120px 0px",
    })
    observer.observe(target)
    return () => observer.disconnect()
  }, [targetId])

  if (count === 0 || cartVisible) return null

  return (
    <button
      type="button"
      className="pos-cart-bar"
      onClick={() => document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "start" })}
    >
      <span className="row" style={{ gap: 8 }}>
        <IconPos size={19} aria-hidden />
        <span className="num">{count} ชิ้น</span>
        <strong className="num">฿{formatBaht(total)}</strong>
      </span>
      <span>ดูตะกร้า</span>
    </button>
  )
}
