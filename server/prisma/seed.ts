import { PrismaClient, MediaType } from '@prisma/client';

const prisma = new PrismaClient();

/**
 * Seeds the database with the same content the frontend currently loads from
 * its local JSON files (homeContent.json, albums.json, threeDSettings.json).
 *
 * Idempotent for development: wipes the relevant tables first, then inserts.
 */
async function main() {
  // ---- Wipe in FK-safe order (children first, assets last) ----
  await prisma.photo.deleteMany();
  await prisma.videoItem.deleteMany();
  await prisma.album.deleteMany();
  await prisma.homeContent.deleteMany();
  await prisma.siteSettings.deleteMany();
  await prisma.threeDAsset.deleteMany();
  await prisma.contactMessage.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.mediaAsset.deleteMany();

  // ---- Media assets ----
  const heroVideo = await prisma.mediaAsset.create({
    data: {
      type: MediaType.VIDEO,
      url: 'https://cdn.pixabay.com/video/2022/10/24/136625-763662148_large.mp4',
      secureUrl: 'https://cdn.pixabay.com/video/2022/10/24/136625-763662148_large.mp4',
      format: 'mp4',
      altText: 'Hero background video',
    },
  });

  const heroPoster = await prisma.mediaAsset.create({
    data: {
      type: MediaType.IMAGE,
      url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=85',
      secureUrl: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=85',
      width: 1920,
      height: 1280,
      format: 'jpg',
      altText: 'Misty forest at dawn',
    },
  });

  const bioPortrait = await prisma.mediaAsset.create({
    data: {
      type: MediaType.IMAGE,
      url: 'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?w=400&q=85',
      secureUrl: 'https://images.unsplash.com/photo-1502920917128-1aa500764cbd?w=400&q=85',
      width: 400,
      height: 400,
      format: 'jpg',
      altText: 'Portrait of Aris Lefkadios',
    },
  });

  const wildlifeCover = await prisma.mediaAsset.create({
    data: {
      type: MediaType.IMAGE,
      url: 'https://images.unsplash.com/photo-1564349683136-77e08dba1ef7?w=1200&q=85',
      secureUrl: 'https://images.unsplash.com/photo-1564349683136-77e08dba1ef7?w=1200&q=85',
      width: 1200,
      height: 800,
      format: 'jpg',
      altText: 'Wildlife album cover',
    },
  });

  const oceanCover = await prisma.mediaAsset.create({
    data: {
      type: MediaType.IMAGE,
      url: 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=1200&q=85',
      secureUrl: 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=1200&q=85',
      width: 1200,
      height: 800,
      format: 'jpg',
      altText: 'Ocean album cover',
    },
  });

  const mountainsCover = await prisma.mediaAsset.create({
    data: {
      type: MediaType.IMAGE,
      url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1200&q=85',
      secureUrl: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1200&q=85',
      width: 1200,
      height: 800,
      format: 'jpg',
      altText: 'Mountains album cover',
    },
  });

  const draftsCover = await prisma.mediaAsset.create({
    data: {
      type: MediaType.IMAGE,
      url: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=85',
      secureUrl: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&q=85',
      width: 1200,
      height: 800,
      format: 'jpg',
      altText: 'Draft album cover',
    },
  });

  // ---- Site settings (singleton) ----
  await prisma.siteSettings.create({
    data: {
      brandFirstName: 'Aris',
      brandLastName: 'Lefkadios',
      contactEmail: 'aris@lefkadios.gr',
      instagramUrl: '#',
      behanceUrl: '#',
      footerCopyright: '© 2026 Aris Lefkadios',
    },
  });

  // ---- Home content (singleton) ----
  await prisma.homeContent.create({
    data: {
      heroOverline: 'Landscape · Wildlife · Travel',
      heroTitle: 'Stories of {highlight} places.',
      heroHighlightedWord: 'silent',
      heroSubtitle:
        'Φωτογραφία τοπίου & ταξιδιού — από τα βάθη του ωκεανού έως τις κορυφές των Άλπεων.',
      heroVideoAssetId: heroVideo.id,
      heroPosterAssetId: heroPoster.id,
      bioTitle: 'Aris Lefkadios',
      bioQuote:
        '«Το τοπίο δεν φωτογραφίζεται. Σε αφήνει να μείνεις λίγο μαζί του και μετά σε διώχνει.»',
      bioText:
        'Φωτογράφος τοπίου και ταξιδιού με βάση την Αθήνα, 15 χρόνια πίσω από τον φακό σε 42 χώρες. Δουλειές δημοσιευμένες σε National Geographic Ελλάδος, Outdoor Photographer και Sidetracked Magazine.',
      bioPortraitAssetId: bioPortrait.id,
    },
  });

  // ---- Albums ----
  const wildlife = await prisma.album.create({
    data: {
      title: 'Άγρια Ζωή',
      label: '— Wildlife —',
      slug: 'wildlife',
      description: '',
      countText: '38 φωτογραφίες',
      coverAssetId: wildlifeCover.id,
      orderIndex: 0,
      isPublished: true,
    },
  });

  await prisma.album.create({
    data: {
      title: 'Ωκεανός',
      label: '— Ocean —',
      slug: 'ocean',
      description: '',
      countText: '52 φωτογραφίες',
      coverAssetId: oceanCover.id,
      orderIndex: 1,
      isPublished: true,
    },
  });

  await prisma.album.create({
    data: {
      title: 'Βουνά',
      label: '— Mountains —',
      slug: 'mountains',
      description: '',
      countText: '47 φωτογραφίες',
      coverAssetId: mountainsCover.id,
      orderIndex: 2,
      isPublished: true,
    },
  });

  await prisma.album.create({
    data: {
      // Unpublished draft — must never appear on public endpoints.
      title: 'Πρόχειρα',
      label: '— Drafts —',
      slug: 'drafts',
      description: 'Work in progress, not for public view.',
      countText: '0 φωτογραφίες',
      coverAssetId: draftsCover.id,
      orderIndex: 99,
      isPublished: false,
    },
  });

  // ---- A few sample photos in the Wildlife album (demonstrates /albums/:slug) ----
  await prisma.photo.createMany({
    data: [
      { albumId: wildlife.id, assetId: wildlifeCover.id, caption: '', altText: 'Wildlife photo 1', orderIndex: 0, isPublished: true },
      { albumId: wildlife.id, assetId: oceanCover.id, caption: '', altText: 'Wildlife photo 2', orderIndex: 1, isPublished: true },
      { albumId: wildlife.id, assetId: mountainsCover.id, caption: '', altText: 'Wildlife photo 3', orderIndex: 2, isPublished: true },
    ],
  });

  // No seeded 3D asset: with none active+published, the public scene uses the
  // built-in procedural camera fallback. Admins upload/activate a GLB to override.

  console.log('[seed] done');
}

main()
  .catch((err) => {
    console.error('[seed] failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
