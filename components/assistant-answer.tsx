import { Fragment, type ReactNode } from "react"

/// จัดรูปคำตอบของน้อง Berry ให้อ่านง่าย — หัวข้อ, รายการ, และบรรทัด "ชื่อ: ตัวเลข" ที่เรียงตัวเลขชิดขวา
/// แปลงเป็น element เองทั้งหมด ไม่ใช้ HTML จากโมเดล · ลิงก์กดได้เฉพาะหัวข้อคู่มือของระบบ ไม่โหลดรูป/ลิงก์ภายนอก

const GUIDE_LINK = /(\/guide(?:#[a-z0-9-]+)?)/g
const MARKDOWN_LINK = /\[([^\]]*)\]\((\/guide(?:#[a-z0-9-]+)?)\)/g
const HEADING = /^(?:#{1,6}\s*(.+)|\*\*([^*]+)\*\*:?)$/
const BULLET = /^[-•*]\s+(.*)$/
const NUMBERED = /^(\d{1,2})[.)]\s+(.*)$/
/// "ยอดสุทธิ: 1,450 บาท" — ค่าต้องเป็นตัวเลข (มีหน่วยสั้น ๆ ได้) ข้อความยาวให้ตัดบรรทัดตามปกติ
const STAT = /^([^:]{1,40}):\s*([-+−‑]?฿?\s?\d[\d,.]*(?:\s?(?:บาท|บิล|รายการ|ใบ|ชิ้น|ขวด|รอบ|%))?)$/

type Block =
  | { type: "heading"; text: string }
  | { type: "text"; text: string }
  | { type: "bullets"; items: string[] }
  | { type: "steps"; start: number; items: string[] }

function toBlocks(answer: string): Block[] {
  const blocks: Block[] = []
  for (const raw of answer.replace(MARKDOWN_LINK, "$1 $2").split("\n")) {
    const line = raw.trim()
    if (!line) continue
    const last = blocks.at(-1)
    const heading = HEADING.exec(line)
    const bullet = BULLET.exec(line)
    const step = NUMBERED.exec(line)
    if (heading) {
      blocks.push({ type: "heading", text: heading[1] ?? heading[2] })
    } else if (bullet) {
      if (last?.type === "bullets") last.items.push(bullet[1])
      else blocks.push({ type: "bullets", items: [bullet[1]] })
    } else if (step) {
      if (last?.type === "steps") last.items.push(step[2])
      else blocks.push({ type: "steps", start: Number(step[1]), items: [step[2]] })
    } else {
      blocks.push({ type: "text", text: line })
    }
  }
  return blocks
}

function links(text: string): ReactNode {
  return text.split(GUIDE_LINK).map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={part} target="_blank" rel="noopener" style={{ color: "var(--brand)", textDecoration: "underline" }}>
        คู่มือ
      </a>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  )
}

/// **ตัวหนา** ในบรรทัด · ดอกจันที่ไม่ครบคู่ถูกตัดทิ้ง
function inline(text: string): ReactNode {
  return text.split(/\*\*([^*]+)\*\*/g).map((part, index) =>
    index % 2 === 1 ? <strong key={index}>{links(part)}</strong> : <Fragment key={index}>{links(part.replaceAll("**", ""))}</Fragment>,
  )
}

function Item({ text }: { text: string }) {
  const stat = STAT.exec(text.replaceAll("**", ""))
  if (!stat) return <li>{inline(text)}</li>
  return (
    <li className="answer-stat">
      <span>{stat[1]}</span>
      <strong className="num">{stat[2]}</strong>
    </li>
  )
}

export function AssistantAnswer({ text }: { text: string }) {
  return (
    <div className="answer">
      {toBlocks(text).map((block, index) => {
        if (block.type === "heading") return <p key={index} className="answer-head">{inline(block.text)}</p>
        if (block.type === "text") return <p key={index}>{inline(block.text)}</p>
        const items = block.items.map((item, i) => <Item key={i} text={item} />)
        return block.type === "steps" ? (
          <ol key={index} start={block.start}>
            {items}
          </ol>
        ) : (
          <ul key={index}>{items}</ul>
        )
      })}
    </div>
  )
}
