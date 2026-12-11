-- Add album-specific background media without changing existing Photo gallery rows.
CREATE TABLE "AlbumMedia" (
    "id" TEXT NOT NULL,
    "albumId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "title" TEXT,
    "caption" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "AlbumMedia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AlbumMedia_albumId_isPublished_deletedAt_sortOrder_idx" ON "AlbumMedia"("albumId", "isPublished", "deletedAt", "sortOrder");
CREATE INDEX "AlbumMedia_albumId_deletedAt_sortOrder_idx" ON "AlbumMedia"("albumId", "deletedAt", "sortOrder");
CREATE INDEX "AlbumMedia_assetId_deletedAt_idx" ON "AlbumMedia"("assetId", "deletedAt");

ALTER TABLE "AlbumMedia" ADD CONSTRAINT "AlbumMedia_albumId_fkey" FOREIGN KEY ("albumId") REFERENCES "Album"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlbumMedia" ADD CONSTRAINT "AlbumMedia_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
