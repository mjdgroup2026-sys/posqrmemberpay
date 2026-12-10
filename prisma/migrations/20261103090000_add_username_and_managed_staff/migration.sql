-- บัญชีพนักงานที่เจ้าของร้านสร้างเอง (username + รหัสผ่าน ไม่ต้องส่งอีเมลเชิญ) — additive ล้วน ไม่แตะข้อมูลเดิม
ALTER TABLE "user" ADD COLUMN "username" TEXT;
ALTER TABLE "user" ADD COLUMN "displayUsername" TEXT;
ALTER TABLE "user" ADD COLUMN "managedByStoreId" TEXT;

CREATE UNIQUE INDEX "user_username_key" ON "user"("username");
CREATE INDEX "user_managedByStoreId_idx" ON "user"("managedByStoreId");
