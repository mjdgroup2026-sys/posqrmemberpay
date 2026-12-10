// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AssistantChat } from "@/components/assistant-chat"

const sse = (event: string, data: object) =>
  new Response(`event: status\ndata: {}\n\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`, { status: 200 })

afterEach(() => vi.unstubAllGlobals())

describe("AssistantChat", () => {
  it("ส่งคำถามพร้อมร้านปัจจุบัน แสดงคำตอบ และทำลิงก์เฉพาะหัวข้อคู่มือ", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      sse("answer", { answer: "ดูที่ [ปิดยอดประจำวัน](/guide#closing) และ https://evil.example/x ![a](https://evil.example/p.png)" }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const { container } = render(<AssistantChat storeId="s1" suggestions={["ปิดยอดทำยังไง"]} />)
    fireEvent.click(screen.getByRole("button", { name: "ปิดยอดทำยังไง" }))

    await waitFor(() => expect(screen.getByRole("link", { name: "คู่มือ" })).toHaveAttribute("href", "/guide#closing"))
    expect(screen.getAllByRole("link")).toHaveLength(1)
    expect(container.querySelector("img")).toBeNull()
    expect(container.textContent).toContain("ดูที่ ปิดยอดประจำวัน คู่มือ และ")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      storeId: "s1",
      messages: [{ role: "user", content: "ปิดยอดทำยังไง" }],
    })
  })

  it("แสดงข้อความภาษาไทยเมื่อไม่สำเร็จ และไม่ส่งข้อความผิดพลาดกลับเป็นประวัติ", async () => {
    const fetchMock = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ error: "ถามถี่เกินไป" }, { status: 429 }))
      .mockResolvedValueOnce(sse("answer", { answer: "ได้แล้ว" }))
    vi.stubGlobal("fetch", fetchMock)
    render(<AssistantChat storeId="s1" suggestions={["สรุปวันนี้"]} />)
    fireEvent.click(screen.getByRole("button", { name: "สรุปวันนี้" }))
    await screen.findByText("ถามถี่เกินไป")
    fireEvent.click(screen.getByRole("button", { name: "สรุปวันนี้" }))
    await screen.findByText("ได้แล้ว")
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string) as { messages: { role: string }[] }
    expect(second.messages.map((m) => m.role)).toEqual(["user", "user"])
  })
})
