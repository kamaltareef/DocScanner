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
npm run deploy     # build on Vercel and publish to https://docscanner-kamal.vercel.app
```

## Structure

```
src/
  app/          router
  components/   layout, shared UI, icons
  hooks/        reusable hooks (install prompt)
  i18n/         i18next setup + he/en translations (Hebrew is RTL)
  lib/          conversion logic (pdf-lib for building PDFs, pdf.js for rendering them)
  pages/        one file per screen; pages/tools/ holds the conversion tools
scripts/        copy-pdfjs-assets.mjs copies pdf.js fonts/cmaps into public/pdfjs on npm install
```

## Roadmap

1. ~~Skeleton: PWA, Hebrew/English, navigation~~
2. ~~Conversion tools: images ↔ PDF, Word → PDF, PowerPoint → PDF, create PDF, edit PDF, merge, split, compress~~
3. Local storage and document management (IndexedDB)
4. Camera scanning with edge detection and filters
5. Document view: reorder/rotate pages, export, share
6. Testing on real phones

Later: OCR, PDF → Word.
