import { createBrowserRouter } from 'react-router'
import { Layout } from '../components/Layout'
import { HomePage } from '../pages/HomePage'
import { SettingsPage } from '../pages/SettingsPage'
import { ToolsPage } from '../pages/ToolsPage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      // Loaded on demand like the tools: the scanner code is only needed here.
      { path: 'scan', lazy: () => import('../pages/ScanPage').then((m) => ({ Component: m.ScanPage })) },
      { path: 'tools', element: <ToolsPage /> },
      // Tool screens load on demand so the PDF libraries stay out of the first download.
      {
        path: 'tools/images-to-pdf',
        lazy: () => import('../pages/tools/ImagesToPdfPage').then((m) => ({ Component: m.ImagesToPdfPage })),
      },
      {
        path: 'tools/word-to-pdf',
        lazy: () => import('../pages/tools/WordToPdfPage').then((m) => ({ Component: m.WordToPdfPage })),
      },
      {
        path: 'tools/powerpoint-to-pdf',
        lazy: () => import('../pages/tools/PowerPointToPdfPage').then((m) => ({ Component: m.PowerPointToPdfPage })),
      },
      {
        path: 'tools/create-pdf',
        lazy: () => import('../pages/tools/CreatePdfPage').then((m) => ({ Component: m.CreatePdfPage })),
      },
      {
        path: 'tools/edit-pdf',
        lazy: () => import('../pages/tools/EditPdfPage').then((m) => ({ Component: m.EditPdfPage })),
      },
      {
        path: 'tools/pdf-to-images',
        lazy: () => import('../pages/tools/PdfToImagesPage').then((m) => ({ Component: m.PdfToImagesPage })),
      },
      { path: 'tools/merge', lazy: () => import('../pages/tools/MergePage').then((m) => ({ Component: m.MergePage })) },
      { path: 'tools/split', lazy: () => import('../pages/tools/SplitPage').then((m) => ({ Component: m.SplitPage })) },
      {
        path: 'tools/compress',
        lazy: () => import('../pages/tools/CompressPage').then((m) => ({ Component: m.CompressPage })),
      },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
])
