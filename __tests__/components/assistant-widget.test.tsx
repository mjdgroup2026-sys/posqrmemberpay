// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AssistantWidget } from "@/components/assistant-widget"
import { assistantSuggestions } from "@/lib/ai/suggestions"

let pathname = "/"
vi.mock("next/navigation", () => ({ usePathname: () => pathname }))

afterEach(() => {
  cleanup()
  pathname = "/"
  window.localStorage.clear()
})

const widget = () => <AssistantWidget storeId="s1" suggestions={["ปิดยอดทำยังไง"]} />

describe("AssistantWidget", () => {
  it("กดปุ่มลอยแล้วเปิดแชต ปิดด้วยปุ่มหรือ Esc โดยข้อความที่พิมพ์ค้างยังอยู่", () => {
    render(widget())
    expect(screen.queryByRole("dialog")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "เปิด น้อง Berry" }))
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ค้างไว้" } })
    fireEvent.click(screen.getByRole("button", { name: "ปิด น้อง Berry" }))
    expect(screen.queryByRole("dialog")).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "เปิด น้อง Berry" }))
    expect(screen.getByRole("textbox")).toHaveValue("ค้างไว้")
    fireEvent.keyDown(window, { key: "Escape" })
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it.each(["/assistant", "/pos", "/mobile-order/pos", "/mobile-order/kitchen", "/mobile-order/tables/t1/billing"])(
    "ซ่อนบนหน้า %s",
    (path) => {
      pathname = path
      render(widget())
      expect(screen.queryByRole("button", { name: "เปิด น้อง Berry" })).toBeNull()
    },
  )

  it.each(["/", "/pos/closing", "/mobile-order/tables"])("แสดงบนหน้า %s", (path) => {
    pathname = path
    render(widget())
    expect(screen.getByRole("button", { name: "เปิด น้อง Berry" })).toBeVisible()
  })

  it("ย่อปุ่มเป็นแถบข้างจอ จำไว้เมื่อโหลดใหม่ และเรียกกลับได้", () => {
    const first = render(widget())
    fireEvent.click(screen.getByRole("button", { name: "ย่อ น้อง Berry" }))
    expect(screen.queryByRole("button", { name: "เปิด น้อง Berry" })).toBeNull()
    first.unmount()

    render(widget())
    expect(screen.queryByRole("button", { name: "เปิด น้อง Berry" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "แสดง น้อง Berry" }))
    expect(screen.getByRole("button", { name: "เปิด น้อง Berry" })).toBeVisible()
  })

  it("คำถามตัวอย่างตามสิทธิ์ · ไม่เกิน 4", () => {
    expect(assistantSuggestions({})).toEqual([])
    expect(assistantSuggestions({ MO_TABLES: ["VIEW"] })).toEqual(["เปิดโต๊ะและปิดบิลทำยังไง"])
    expect(assistantSuggestions({ REPORTS: ["VIEW"], POS_CLOSING: ["VIEW"], MO_TABLES: ["VIEW"] })).toHaveLength(4)
  })
})
