-- Phase 22 (2/2) — สวิตช์ผู้ช่วย AI รายร้าน (ค่าเริ่มต้นปิด) + backfill สิทธิ์ดูส่วนต่างปิดยอดของทุกคน

-- AlterTable
ALTER TABLE "store" ADD COLUMN     "aiEnabled" BOOLEAN NOT NULL DEFAULT false;

-- เฉพาะบทบาทตั้งต้นสองชื่อนี้ (เจ้าของสั่ง: เจ้าของร้านหรือผู้จัดการร้านเท่านั้น · ผู้ดูแลระบบเป็นบทบาทสิทธิ์เต็ม)
-- บทบาทที่ร้านเปลี่ยนชื่อ/สร้างเองต้องติ๊กใน /roles · idempotent
INSERT INTO "role_permission" ("id", "roleId", "resource", "actions")
SELECT 'rp_' || md5(r."id" || ':CLOSING_VARIANCE'), r."id", 'CLOSING_VARIANCE'::"ResourceKey", ARRAY['VIEW']::"PermissionAction"[]
FROM "role" r
WHERE r."name" IN ('ผู้จัดการร้าน', 'ผู้ดูแลระบบ')
ON CONFLICT ("roleId", "resource") DO NOTHING;
