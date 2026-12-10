import { GUIDE_FAQ, GUIDE_GROUPS } from "@/lib/guide-content"

/// คู่มือสำหรับผู้ช่วย AI (F34) — อ่านทีละหัวข้อ ไม่ยัดทั้งเล่มเข้า prompt
/// มี 20 กว่าหัวข้อ จึงให้โมเดลเลือกจากรายชื่อใน description ของ tool ได้เลย ไม่ต้องมีขั้นค้นหาแยก

const FAQ_ID = "faq"

const SECTIONS = GUIDE_GROUPS.flatMap((group) => group.sections)

export const GUIDE_SECTION_IDS: string[] = [...SECTIONS.map((s) => s.id), FAQ_ID]

export function guideTopicList(): string {
  return [...SECTIONS.map((s) => `${s.id} = ${s.title}`), `${FAQ_ID} = คำถามที่พบบ่อย`].join("\n")
}

export function readGuideSection(sectionId: string) {
  if (sectionId === FAQ_ID) {
    return { found: true as const, title: "คำถามที่พบบ่อย", link: "/guide", faq: GUIDE_FAQ }
  }
  const section = SECTIONS.find((s) => s.id === sectionId)
  if (!section) return { found: false as const, message: "ไม่พบหัวข้อนี้ในคู่มือ" }
  return {
    found: true as const,
    title: section.title,
    audience: section.audience,
    intro: section.intro,
    steps: section.steps,
    tips: section.tips,
    link: `/guide#${section.id}`,
  }
}
