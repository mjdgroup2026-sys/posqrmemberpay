import type { SVGProps } from "react"

/// ไอคอนน้อง Berry — การ์ตูนผู้หญิงน่ารักใส่หูฟังมีไมค์ (วาดเอง) · เป็นภาพสีเต็มในวงกลม
/// สีผม/ผิว/แก้มเป็นสีของตัวการ์ตูน (ไม่ตามธีม) ส่วนหูฟังใช้ var(--brand) ให้เข้ากับสีร้าน
export function BerryIcon({ size = 24, ...props }: SVGProps<SVGSVGElement> & { size?: number | string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <defs>
        <clipPath id="berry-clip">
          <circle cx="32" cy="32" r="32" />
        </clipPath>
      </defs>
      <g clipPath="url(#berry-clip)">
        <circle cx="32" cy="32" r="32" fill="#FFF1E8" />
        {/* ผมด้านหลังประบ่า */}
        <path d="M11 34C11 12 53 12 53 34V51C53 55 50 57 46 57H18C14 57 11 55 11 51Z" fill="#5A3330" />
        {/* ไหล่/เสื้อ */}
        <path d="M13 66C13 55 21 51 32 51C43 51 51 55 51 66Z" fill="#FFFFFF" />
        <path d="M25 51.500C27 55 29.500 56.500 32 56.500C34.500 56.500 37 55 39 51.500" stroke="#FF8FA0" strokeWidth="2.200" />
        {/* คอ */}
        <rect x="28" y="44" width="8" height="9" rx="3" fill="#FFD7BC" />
        {/* ใบหน้า */}
        <ellipse cx="32" cy="32" rx="15.500" ry="16" fill="#FFE5D0" />
        {/* หน้าม้า */}
        <path d="M16 31C14.500 12 49.500 12 48 31C44.500 25.500 38.500 21 32 19.500C26.500 22.500 21 27 16 31Z" fill="#5A3330" />
        {/* ตากลมโต + ไฮไลต์ */}
        <ellipse cx="25.500" cy="35" rx="2.700" ry="3.300" fill="#3A201E" />
        <ellipse cx="38.500" cy="35" rx="2.700" ry="3.300" fill="#3A201E" />
        <circle cx="26.500" cy="33.700" r="1.100" fill="#FFFFFF" />
        <circle cx="39.500" cy="33.700" r="1.100" fill="#FFFFFF" />
        {/* แก้มแดง + ยิ้ม */}
        <ellipse cx="20.800" cy="40" rx="2.800" ry="1.800" fill="#FF9AA5" opacity="0.65" />
        <ellipse cx="43.200" cy="40" rx="2.800" ry="1.800" fill="#FF9AA5" opacity="0.65" />
        <path d="M29 41.500Q32 45 35 41.500" stroke="#C2575F" strokeWidth="1.500" />
        {/* หูฟัง + ไมค์ */}
        <path d="M13.500 33C13.500 8 50.500 8 50.500 33" stroke="var(--brand)" strokeWidth="3.200" />
        <rect x="9.500" y="28" width="8" height="13" rx="4" fill="var(--brand)" />
        <rect x="46.500" y="28" width="8" height="13" rx="4" fill="var(--brand)" />
        <rect x="11.200" y="30.500" width="2.200" height="5" rx="1.100" fill="#FFFFFF" opacity="0.45" />
        <rect x="50.600" y="30.500" width="2.200" height="5" rx="1.100" fill="#FFFFFF" opacity="0.45" />
        <path d="M13.500 40C13.500 48 19 50.500 25.500 49.500" stroke="var(--brand)" strokeWidth="1.800" />
        <circle cx="27.500" cy="49.300" r="2.200" fill="var(--brand)" />
      </g>
    </svg>
  )
}
