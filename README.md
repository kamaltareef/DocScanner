# DocScan

A document scanner and image/PDF converter that runs entirely in the browser and installs on Android and iPhone as a PWA. Files never leave the device.

## Commands

```bash
npm install        # once, after cloning
npm run dev        # dev server at http://localhost:5173 (also reachable from your phone on the same Wi-Fi)
npm run build      # type-check and build to dist/
npm run preview    # serve the built app at http://localhost:4173
npm run lint       # oxlint
npm run icons      # regenerate app icons from public/favicon.svg
```

## Structure

```
src/
  app/          router
  components/   layout, shared UI, icons
  hooks/        reusable hooks (install prompt)
  i18n/         i18next setup + he/en translations (Hebrew is RTL)
  pages/        one file per screen
```

## Roadmap

1. ~~Skeleton: PWA, Hebrew/English, navigation~~
2. Local storage and document management (IndexedDB)
3. Camera scanning with edge detection and filters
4. Document view: reorder/rotate pages, export, share
5. Conversions: images ↔ PDF, import files
6. PDF tools: merge, split, compress
7. Testing on real phones

Later: OCR, PDF → Word.
