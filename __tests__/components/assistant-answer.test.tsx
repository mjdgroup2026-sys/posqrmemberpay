// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { AssistantAnswer } from "@/components/assistant-answer"

afterEach(cleanup)

describe("AssistantAnswer", () => {
  it("แยกหัวข้อ รายการ ขั้นตอน และบรรทัดตัวเลข", () => {
    const { container } = render(
      <AssistantAnswer
        text={"วันนี้ขายได้ 1,450 บาทค่ะ\n\n**ยอดขาย**\n- ยอดขายสุทธิ: 1,450 บาท\n- เหตุผล: กดผิดโต๊ะ\n\n1. นับเงิน\n2. กด **ยืนยันปิดยอด**"}
      />,
    )
    expect(container.querySelector(".answer-head")).toHaveTextContent("ยอดขาย")
    const stat = container.querySelectorAll(".answer-stat")
    expect(stat).toHaveLength(1)
    expect(stat[0].querySelector("strong")).toHaveTextContent("1,450 บาท")
    expect(container.querySelectorAll("ul li")).toHaveLength(2)
    expect(container.querySelectorAll("ol li")).toHaveLength(2)
    expect(container.textContent).not.toContain("**")
  })

  it("ไม่สร้าง HTML จากข้อความของโมเดล และลิงก์ได้เฉพาะคู่มือ", () => {
    const { container } = render(
      <AssistantAnswer text={'<img src="x" onerror="alert(1)"> [กดที่นี่](https://evil.example)\n- ดู [ปิดยอด](/guide#closing)'} />,
    )
    expect(container.querySelector("img")).toBeNull()
    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(screen.getByRole("link")).toHaveAttribute("href", "/guide#closing")
  })
})
