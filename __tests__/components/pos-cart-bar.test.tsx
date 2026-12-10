// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { PosCartBar } from "@/components/pos-cart-bar"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.body.innerHTML = ""
})

function cartSection() {
  const section = document.createElement("section")
  section.id = "pos-cart"
  section.scrollIntoView = vi.fn()
  document.body.appendChild(section)
  return section
}

describe("PosCartBar", () => {
  it("ตะกร้าว่าง = ไม่มีแถบ", () => {
    render(<PosCartBar targetId="pos-cart" count={0} total={0} />)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("แสดงจำนวนกับยอด กดแล้วเลื่อนไปที่ตะกร้า", () => {
    const section = cartSection()
    render(<PosCartBar targetId="pos-cart" count={3} total={245} />)
    const bar = screen.getByRole("button", { name: /3 ชิ้น.*฿245\.00.*ดูตะกร้า/ })
    fireEvent.click(bar)
    expect(section.scrollIntoView).toHaveBeenCalled()
  })

  it("ซ่อนเมื่อตะกร้าอยู่บนจอแล้ว และกลับมาเมื่อเลื่อนพ้น", () => {
    cartSection()
    let notify: (visible: boolean) => void = () => {}
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          notify = (visible) => callback([{ isIntersecting: visible }])
        }
        observe() {}
        disconnect() {}
      },
    )
    render(<PosCartBar targetId="pos-cart" count={1} total={75} />)
    act(() => notify(true))
    expect(screen.queryByRole("button")).toBeNull()
    act(() => notify(false))
    expect(screen.getByRole("button")).toBeVisible()
  })
})
