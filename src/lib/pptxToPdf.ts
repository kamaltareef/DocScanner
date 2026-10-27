import { getInstanceByDom, type EChartsOption } from 'echarts'
import html2canvas from 'html2canvas-pro'
import { PDFDocument } from 'pdf-lib'
import { init } from 'pptx-preview'
import type { Progress } from './convert'
import { UnsupportedPowerPointError } from './errors'
import { canvasToBlob } from './images'
import { settle } from './settle'

// Slides are laid out this wide, then captured at 1.5× (1920 px for a 16:9 deck).
const RENDER_WIDTH = 1280
const SCALE = 1.5
// The slide renderer's title for charts that have none ("chart title" in Chinese).
const PLACEHOLDER_CHART_TITLE = '图表标题'
// Office's default theme colours, for charts that take their colours from the theme.
const OFFICE_COLORS = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47']

type ChartOption = EChartsOption & {
  color?: string[]
  title?: { text?: string }[]
  legend?: { show?: boolean }[]
  series?: { name?: string }[]
}

/**
 * Charts are drawn by ECharts a moment after the slide, with a grow-in
 * animation. Redraw them at once in their final state, and fill in what the
 * renderer leaves out: theme colours, and a title the way PowerPoint picks
 * one (a chart with one series is titled with its name).
 */
async function finishCharts(host: HTMLElement) {
  const nodes = [...host.querySelectorAll<HTMLElement>('.chart-node')]
  if (nodes.length === 0) return
  // The renderer starts the charts from a zero-delay timer.
  await new Promise((resolve) => setTimeout(resolve, 50))
  for (const node of nodes) {
    const chart = getInstanceByDom(node)
    if (!chart) continue
    const option = chart.getOption() as ChartOption
    if (!option.color?.length) option.color = OFFICE_COLORS
    for (const title of option.title ?? []) {
      if (title.text !== PLACEHOLDER_CHART_TITLE) continue
      const single = option.series?.length === 1 ? (option.series[0].name ?? '') : ''
      title.text = single
      // The legend would only repeat the title.
      if (single) for (const legend of option.legend ?? []) legend.show = false
    }
    chart.setOption({ ...option, animation: false }, true)
  }
}

export async function pptxToPdf(file: Blob, onProgress?: Progress) {
  // Laid out behind the app so the user never sees it, like the Word converter.
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;top:0;left:0;z-index:-1;pointer-events:none;width:max-content'
  host.setAttribute('aria-hidden', 'true')
  document.body.append(host)

  const previewer = init(host, { width: RENDER_WIDTH, mode: 'list' })
  try {
    try {
      await previewer.preview(await file.arrayBuffer())
    } catch (e) {
      // Old .ppt files and other non-.pptx files fail here.
      throw new UnsupportedPowerPointError(e instanceof Error ? e.message : String(e))
    }
    await settle(host)
    await finishCharts(host)

    const slides = [...host.querySelectorAll<HTMLElement>('.pptx-preview-slide-wrapper')]
    if (slides.length === 0) throw new UnsupportedPowerPointError('No slides found')

    // The page keeps the presentation's own slide size, which the reader gives in points.
    const { width: pageWidth, height: pageHeight } = previewer.pptx

    const pdf = await PDFDocument.create()
    for (const [i, slide] of slides.entries()) {
      // The wrapper adds a gap below each slide; capture only the slide itself.
      slide.style.margin = '0'
      const shot = await html2canvas(slide, {
        scale: SCALE,
        backgroundColor: '#ffffff',
        logging: false,
        windowWidth: Math.max(window.innerWidth, host.scrollWidth),
        windowHeight: Math.max(window.innerHeight, host.scrollHeight),
      })
      const jpg = await canvasToBlob(shot, 'image/jpeg', 0.9)
      shot.width = shot.height = 0
      const embedded = await pdf.embedJpg(new Uint8Array(await jpg.arrayBuffer()))
      pdf.addPage([pageWidth, pageHeight]).drawImage(embedded, { x: 0, y: 0, width: pageWidth, height: pageHeight })
      onProgress?.(i + 1, slides.length)
    }

    const bytes = await pdf.save()
    return new Blob([bytes as BlobPart], { type: 'application/pdf' })
  } finally {
    previewer.destroy()
    host.remove()
  }
}
