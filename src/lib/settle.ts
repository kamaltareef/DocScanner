/** Waits until fonts and images inside a rendered document have loaded. */
export async function settle(root: HTMLElement) {
  await document.fonts.ready
  await Promise.all(
    [...root.querySelectorAll('img')]
      .filter((img) => !img.complete)
      .map(
        (img) =>
          new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true })
            img.addEventListener('error', resolve, { once: true })
          }),
      ),
  )
}
