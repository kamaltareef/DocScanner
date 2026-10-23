import { createBrowserRouter } from 'react-router'
import { Layout } from '../components/Layout'
import { HomePage } from '../pages/HomePage'
import { ScanPage } from '../pages/ScanPage'
import { SettingsPage } from '../pages/SettingsPage'
import { ToolsPage } from '../pages/ToolsPage'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'scan', element: <ScanPage /> },
      { path: 'tools', element: <ToolsPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
])
