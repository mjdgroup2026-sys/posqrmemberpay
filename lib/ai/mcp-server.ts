import "server-only"
import { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"
import { canView, type AiActor } from "@/lib/ai/actor"
import { getDailySummary, SUMMARY_RESOURCES } from "@/lib/ai/daily-summary"
import { GUIDE_SECTION_IDS, guideTopicList, readGuideSection } from "@/lib/ai/guide"

/// MCP server ของผู้ช่วย AI (Phase 22) — สร้างใหม่ต่อคำถาม ผูกกับผู้ถามคนเดียว
///
/// ประกาศเฉพาะ tool ที่ผู้ถามมีสิทธิ์ · ตัว tool ตรวจสิทธิ์ซ้ำรายส่วน · **อ่านอย่างเดียว** ไม่มี tool ที่เขียนข้อมูล
/// และไม่มี tool ที่รัน SQL อิสระ

function asText(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] }
}

export function createAssistantMcpServer(actor: AiActor): McpServer {
  const server = new McpServer({ name: "mjd-assistant", version: "1.0.0" })
  if (!canView(actor, "AI_ASSISTANT")) return server

  server.registerTool(
    "guide_read",
    {
      description: `อ่านคู่มือการใช้งานระบบ 1 หัวข้อ ใช้เมื่อผู้ใช้ถามว่าทำอย่างไร/ทำไมทำไม่ได้\nหัวข้อที่มี:\n${guideTopicList()}`,
      inputSchema: z.object({ sectionId: z.enum(GUIDE_SECTION_IDS as [string, ...string[]]) }),
    },
    async ({ sectionId }) => asText(readGuideSection(sectionId)),
  )

  if (SUMMARY_RESOURCES.some((resource) => canView(actor, resource))) {
    server.registerTool(
      "daily_summary",
      {
        description:
          "ข้อมูลสรุปของร้านในวันหนึ่ง: ยอดขาย บิลที่ยกเลิก การปิดยอดและยอดขาด/เกิน บิลรอธนาคารยืนยัน สินค้าใกล้หมด",
        inputSchema: z.object({ date: z.string().optional().describe("YYYY-MM-DD ไม่ระบุ = วันนี้") }),
      },
      async ({ date }) => asText(await getDailySummary(actor, date)),
    )
  }

  return server
}
