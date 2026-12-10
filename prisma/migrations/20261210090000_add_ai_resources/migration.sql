-- Phase 22 (1/2) — resource ใหม่ของผู้ช่วย AI
-- แยกไฟล์จากที่ใช้ค่าใหม่ เพราะ PostgreSQL ห้ามใช้ค่า enum ที่เพิ่งเพิ่มในทรานแซคชันเดียวกัน
ALTER TYPE "ResourceKey" ADD VALUE 'AI_ASSISTANT';
ALTER TYPE "ResourceKey" ADD VALUE 'CLOSING_VARIANCE';
