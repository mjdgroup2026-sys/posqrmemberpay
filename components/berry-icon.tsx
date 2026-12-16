import type { ImgHTMLAttributes } from "react"

/// ไอคอนของน้อง Berry — ใช้รูปที่เจ้าของระบบให้ (public/berry.png) · เป็นรูปสีเต็ม ไม่เปลี่ยนตาม currentColor
export function BerryIcon({ size = 24, style, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, "width" | "height" | "src" | "alt"> & { size?: number | string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/berry.png" alt="" width={size} height={size} style={{ objectFit: "contain", ...style }} {...props} />
  )
}
