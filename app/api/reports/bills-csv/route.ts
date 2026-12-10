import { NextResponse, type NextRequest } from "next/server"
import { requireStoreAccess } from "@/lib/permissions"
import { storeErrorMessage } from "@/lib/store-errors"
import { listBillsForExport } from "@/lib/queries"
import { resolveDayRange } from "@/lib/day"
import { buildBillsCsv } from "@/lib/sales-csv"

/// ดาวน์โหลดบิลขายเป็น CSV ระดับบิล (1 แถว = 1 บิล) — `?from=&to=&voided=0` (ไม่ส่ง = รวมบิลที่ยกเลิกพร้อมคอลัมน์สถานะ)
///
/// ด่านเดียวกับ /api/reports/sales-csv: ร้านที่ทำงานอยู่ + สิทธิ์ REPORTS:VIEW · ช่วงวันผ่าน resolveDayRange (ห้ามอนาคต · เพดาน 366 วัน)
export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  let storeId: string
  try {
    storeId = (await requireStoreAccess(["REPORTS", "VIEW"])).storeId
  } catch (error) {
    const message = storeErrorMessage(error)
    const status = error instanceof Error && error.message === "UNAUTHENTICATED" ? 401 : 403
    return NextResponse.json({ ok: false, error: message }, { status })
  }

  const range = resolveDayRange(params.get("from"), params.get("to"))
  const includeVoided = params.get("voided") !== "0"
  const rows = await listBillsForExport(storeId, range, includeVoided)

  return new NextResponse(buildBillsCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bills-${range.from}-to-${range.to}.csv"`,
      // รายงานเงินของร้าน — ห้ามให้ cache ใดเก็บไว้
      "Cache-Control": "no-store",
    },
  })
}
