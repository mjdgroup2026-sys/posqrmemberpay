import type { SVGProps } from "react"

/// ไอคอนของน้อง Berry — ผู้หญิงใส่หูฟังมีไมค์ (วาดเอง lucide ไม่มี) · สีตาม currentColor จึงใช้ได้ทั้งบนพื้นแบรนด์และในเมนู
export function BerryIcon({ size = 24, ...props }: SVGProps<SVGSVGElement> & { size?: number | string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" {...props}>
      {/* ผมประบ่ากับหน้าม้า — เจาะช่องใบหน้าด้วย evenodd */}
      <path
        fill="currentColor"
        stroke="none"
        fillRule="evenodd"
        d="M16 5C9.8 5 7.5 10 7.5 16v7c0 1.700 1 2.500 2.700 2.500h11.600c1.700 0 2.700-.8 2.700-2.500v-7C24.500 10 22.200 5 16 5Zm-5.200 10c3.400-.1 6.900-1.500 8.700-3.800.4 1.600.9 2.600 1.700 3.300V18c0 3.400-2.200 6-5.200 6s-5.200-2.600-5.200-6v-3Z"
      />
      {/* ตาและรอยยิ้ม */}
      <circle cx="13.6" cy="17.8" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="18.4" cy="17.8" r="1.1" fill="currentColor" stroke="none" />
      <path d="M14 20.800c1.200 1 2.800 1 4 0" strokeWidth="1.3" />
      {/* หูฟัง + ก้านไมค์ */}
      <path d="M5 16v-2C5 7.400 9.900 2.500 16 2.500S27 7.400 27 14v2" strokeWidth="2" />
      <rect x="3" y="14" width="5" height="8.5" rx="2.4" fill="currentColor" stroke="none" />
      <rect x="24" y="14" width="5" height="8.5" rx="2.4" fill="currentColor" stroke="none" />
      <path d="M26.500 22c0 4.500-3.200 7-7.500 7" strokeWidth="1.600" />
      <circle cx="18" cy="29" r="1.8" fill="currentColor" stroke="none" />
    </svg>
  )
}
