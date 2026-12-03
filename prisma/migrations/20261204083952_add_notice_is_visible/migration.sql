-- NoticeDocumentに社員への公開フラグを追加
ALTER TABLE "NoticeDocument" ADD COLUMN "is_visible" BOOLEAN NOT NULL DEFAULT false;
