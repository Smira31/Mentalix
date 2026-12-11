// Локальный Canvas-рендер PNG 1080x1350 (личка) и 1080x1920 (сторис) за 0 ₽.
// Использует загруженные локально шрифты Onest + Lora Italic (без внешних CDN).

export const CARD_FORMATS = {
  feed: { id: 'feed', width: 1080, height: 1350, label: '4:5 Личка' },
  story: { id: 'story', width: 1080, height: 1920, label: '9:16 Сторис' },
}

const PALETTE = {
  obsidian: '#080807',
  text: '#F3F0E9',
  textMuted: 'rgba(243, 240, 233, 0.56)',
  textFaint: 'rgba(243, 240, 233, 0.34)',
  amber: {
    depth: '#211C16',
    light: '#EDBD60',
    glow: 'rgba(237, 189, 96, 0.22)',
    plateGlow: 'rgba(237, 189, 96, 0.14)',
    plateBorder: 'rgba(237, 189, 96, 0.42)',
  },
  azure: {
    depth: '#101621',
    light: '#93C8EF',
    glow: 'rgba(147, 200, 239, 0.2)',
    plateGlow: 'rgba(147, 200, 239, 0.13)',
    plateBorder: 'rgba(147, 200, 239, 0.42)',
  },
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function wrapTextLines(ctx, text, maxWidth) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const lines = []
  let current = ''

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate
    } else {
      lines.push(current)
      current = word
    }
  }
  if (current) lines.push(current)
  return lines
}

function drawSubtleGrain(ctx, width, height) {
  // Детерминированное лёгкое плёночное зерно (без Math.random).
  ctx.save()
  ctx.fillStyle = 'rgba(243, 240, 233, 0.022)'
  let seed = 4217
  const step = 18
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      if ((seed & 7) === 0) {
        ctx.fillRect(x + (seed % 9), y + ((seed >> 4) % 9), 2, 2)
      }
    }
  }
  ctx.restore()
}

function drawBackdrop(ctx, width, height, accent) {
  ctx.fillStyle = PALETTE.obsidian
  ctx.fillRect(0, 0, width, height)

  // Глубокий кинематографический свет сверху-слева.
  const topGlow = ctx.createRadialGradient(
    width * 0.22,
    height * 0.2,
    40,
    width * 0.35,
    height * 0.28,
    width * 0.92
  )
  topGlow.addColorStop(0, accent.glow)
  topGlow.addColorStop(0.45, accent.depth)
  topGlow.addColorStop(1, 'rgba(8, 8, 7, 0)')
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, width, height)

  // Второй мягкий рефлекс снизу-справа.
  const bottomGlow = ctx.createRadialGradient(
    width * 0.84,
    height * 0.78,
    20,
    width * 0.8,
    height * 0.78,
    width * 0.65
  )
  bottomGlow.addColorStop(0, accent.plateGlow)
  bottomGlow.addColorStop(1, 'rgba(8, 8, 7, 0)')
  ctx.fillStyle = bottomGlow
  ctx.fillRect(0, 0, width, height)

  drawSubtleGrain(ctx, width, height)

  // Тонкая внешняя рамка кинокадра.
  const inset = 54
  drawRoundedRect(ctx, inset, inset, width - inset * 2, height - inset * 2, 36)
  ctx.strokeStyle = 'rgba(243, 240, 233, 0.1)'
  ctx.lineWidth = 2
  ctx.stroke()
}

function drawFourPlates(ctx, x, y, width, height, accent) {
  const gap = 18
  const plateW = (width - gap * 3) / 4
  const labels = ['01', '02', '03', '04']

  for (let i = 0; i < 4; i += 1) {
    const px = x + i * (plateW + gap)
    const isPrivatePlate = i === 2

    drawRoundedRect(ctx, px, y, plateW, height, 20)
    ctx.fillStyle = isPrivatePlate ? 'rgba(243, 240, 233, 0.035)' : accent.plateGlow
    ctx.fill()

    ctx.strokeStyle = isPrivatePlate ? 'rgba(243, 240, 233, 0.14)' : accent.plateBorder
    ctx.lineWidth = 1.6
    ctx.stroke()

    // Тонкая световая полоса сверху пластины.
    if (!isPrivatePlate) {
      drawRoundedRect(ctx, px + 22, y + 18, plateW - 44, 4, 2)
      ctx.fillStyle = accent.light
      ctx.fill()
    } else {
      // Для приватного кадра №3 только сдержанная точка - без раскрытия текста.
      ctx.beginPath()
      ctx.arc(px + plateW / 2, y + 20, 4, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(243, 240, 233, 0.32)'
      ctx.fill()
    }

    ctx.font = '500 22px "JetBrains Mono", monospace'
    ctx.fillStyle = isPrivatePlate ? PALETTE.textFaint : PALETTE.textMuted
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(labels[i], px + 20, y + height - 16)
  }
}

function drawFooter(ctx, width, height, accent) {
  const padX = 104
  const dividerY = height - 210

  ctx.strokeStyle = 'rgba(243, 240, 233, 0.1)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(padX, dividerY)
  ctx.lineTo(width - padX, dividerY)
  ctx.stroke()

  // Тихий вопрос-приглашение.
  ctx.font = 'italic 400 32px "Lora", Georgia, serif'
  ctx.fillStyle = PALETTE.textMuted
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('А какой кадр у тебя?', padX, dividerY + 34)

  // Нижняя строка: маленький MENTALIX + app.mentalix.space.
  const brandY = height - 102
  ctx.font = '600 24px "Onest", sans-serif'
  ctx.fillStyle = accent.light
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('M E N T A L I X', padX, brandY)

  ctx.font = '500 24px "JetBrains Mono", monospace'
  ctx.fillStyle = PALETTE.textFaint
  ctx.textAlign = 'right'
  ctx.fillText('app.mentalix.space/day', width - padX, brandY)
}

async function ensureFontsReady() {
  if (typeof document === 'undefined' || !document.fonts) return
  try {
    await Promise.all([
      document.fonts.load('700 64px "Onest"'),
      document.fonts.load('italic 400 42px "Lora"'),
      document.fonts.load('500 24px "JetBrains Mono"'),
    ])
    await document.fonts.ready
  } catch {
    // Fallback на уже загруженные шрифты.
  }
}

export async function renderDayCardToCanvas(publicCard, formatId = 'feed') {
  await ensureFontsReady()

  const format = CARD_FORMATS[formatId] || CARD_FORMATS.feed
  const { width, height } = format
  const accent = PALETTE[publicCard?.tone] || PALETTE.amber
  const isStory = format.id === 'story'

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable')

  drawBackdrop(ctx, width, height, accent)

  const padX = 104
  const contentW = width - padX * 2

  // Верхняя строка: мета-подпись + дата (всегда календарная).
  const topY = isStory ? 164 : 118
  ctx.font = '500 24px "JetBrains Mono", monospace'
  ctx.fillStyle = PALETTE.textFaint
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('ДЕНЬ В ЧЕТЫРЁХ КАДРАХ', padX, topY)

  ctx.font = '600 26px "JetBrains Mono", monospace'
  ctx.fillStyle = accent.light
  ctx.textAlign = 'right'
  ctx.fillText(String(publicCard?.shortDate || '').toUpperCase(), width - padX, topY)

  // 4 кинопластины.
  const platesY = isStory ? 248 : 186
  const platesH = isStory ? 132 : 112
  drawFourPlates(ctx, padX, platesY, contentW, platesH, accent)

  // Центр композиции: название дня (Onest) + финальная фраза (Lora Italic).
  const titleFontSize = isStory ? 90 : 82
  ctx.font = `700 ${titleFontSize}px "Onest", sans-serif`
  const titleLines = wrapTextLines(ctx, publicCard?.title || 'Пока без названия', contentW)
  const titleLineHeight = titleFontSize * 1.08

  const lineFontSize = isStory ? 46 : 42
  ctx.font = `italic 400 ${lineFontSize}px "Lora", Georgia, serif`
  const quoteLines = wrapTextLines(ctx, publicCard?.line || '', contentW)
  const quoteLineHeight = lineFontSize * 1.42

  const blockHeight = titleLines.length * titleLineHeight + 48 + quoteLines.length * quoteLineHeight
  const centerRegionTop = platesY + platesH + (isStory ? 120 : 70)
  const centerRegionBottom = height - 340
  let cursorY =
    centerRegionTop + Math.max(24, (centerRegionBottom - centerRegionTop - blockHeight) * 0.44)

  // Маленький золотой/лазурный маркер перед названием.
  ctx.beginPath()
  ctx.arc(padX + 7, cursorY - 34, 6, 0, Math.PI * 2)
  ctx.fillStyle = accent.light
  ctx.fill()

  ctx.font = `700 ${titleFontSize}px "Onest", sans-serif`
  ctx.fillStyle = PALETTE.text
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  for (const line of titleLines) {
    ctx.fillText(line, padX, cursorY)
    cursorY += titleLineHeight
  }

  cursorY += 42
  ctx.font = `italic 400 ${lineFontSize}px "Lora", Georgia, serif`
  ctx.fillStyle = 'rgba(243, 240, 233, 0.84)'
  for (const line of quoteLines) {
    ctx.fillText(line, padX, cursorY)
    cursorY += quoteLineHeight
  }

  // Публичные 3 метки (строго без ответа №3 «Голос»!).
  const tags = Array.isArray(publicCard?.publicTags) ? publicCard.publicTags : []
  if (tags.length > 0) {
    const tagsY = height - 306
    let tagX = padX
    ctx.font = '500 22px "Onest", sans-serif'
    ctx.textBaseline = 'middle'

    for (const tag of tags) {
      const label = `${tag.frame} · ${tag.label}`
      const textW = ctx.measureText(label).width
      const pillW = textW + 34
      if (tagX + pillW > width - padX) break

      drawRoundedRect(ctx, tagX, tagsY, pillW, 48, 24)
      ctx.fillStyle = 'rgba(243, 240, 233, 0.05)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(243, 240, 233, 0.14)'
      ctx.lineWidth = 1.2
      ctx.stroke()

      ctx.fillStyle = PALETTE.textMuted
      ctx.textAlign = 'left'
      ctx.fillText(label, tagX + 17, tagsY + 25)
      tagX += pillW + 14
    }
  }

  drawFooter(ctx, width, height, accent)
  return canvas
}

export async function renderWeekCardToCanvas(weekSummary, formatId = 'feed') {
  await ensureFontsReady()

  const format = CARD_FORMATS[formatId] || CARD_FORMATS.feed
  const { width, height } = format
  const accent = PALETTE.amber
  const isStory = format.id === 'story'

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable')

  drawBackdrop(ctx, width, height, accent)

  const padX = 104
  const contentW = width - padX * 2
  const topY = isStory ? 164 : 114

  ctx.font = '500 24px "JetBrains Mono", monospace'
  ctx.fillStyle = PALETTE.textFaint
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('МОЯ ЖИВАЯ НЕДЕЛЯ', padX, topY)

  ctx.font = '600 24px "JetBrains Mono", monospace'
  ctx.fillStyle = accent.light
  ctx.textAlign = 'right'
  ctx.fillText(String(weekSummary?.rangeLabel || '').toUpperCase(), width - padX, topY)

  const headerY = topY + 66
  ctx.font = `700 ${isStory ? 72 : 62}px "Onest", sans-serif`
  ctx.fillStyle = PALETTE.text
  ctx.textAlign = 'left'
  ctx.fillText('7 дней, 7 сюжетов', padX, headerY)

  const days = weekSummary?.days || []
  const listStartY = headerY + (isStory ? 148 : 114)
  const rowH = isStory ? 156 : 104
  const rowGap = isStory ? 22 : 14

  for (let i = 0; i < days.length && i < 7; i += 1) {
    const day = days[i]
    const rowY = listStartY + i * (rowH + rowGap)
    const rowAccent = PALETTE[day.tone] || PALETTE.amber

    drawRoundedRect(ctx, padX, rowY, contentW, rowH, 22)
    ctx.fillStyle = 'rgba(243, 240, 233, 0.04)'
    ctx.fill()
    ctx.strokeStyle = rowAccent.plateBorder
    ctx.lineWidth = 1.4
    ctx.stroke()

    // Дата слева.
    ctx.font = '600 24px "JetBrains Mono", monospace'
    ctx.fillStyle = rowAccent.light
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(day.shortDate || '').toUpperCase(), padX + 30, rowY + rowH / 2)

    // Название дня.
    ctx.font = `600 ${isStory ? 34 : 30}px "Onest", sans-serif`
    ctx.fillStyle = PALETTE.text
    ctx.fillText(day.title || 'Пока без названия', padX + 188, rowY + rowH / 2)
  }

  drawFooter(ctx, width, height, accent)
  return canvas
}

export function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('Не удалось собрать PNG'))
    }, 'image/png')
  })
}

export async function shareOrDownloadPng({ blob, filename, title, preferShare = true }) {
  const file = new File([blob], filename, { type: 'image/png' })

  if (
    preferShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: title || 'День в четырёх кадрах - Mentalix',
        text: 'А какой кадр у тебя? app.mentalix.space/day',
        files: [file],
      })
      return { method: 'share' }
    } catch (error) {
      if (error?.name === 'AbortError') {
        return { method: 'cancelled' }
      }
      // Переходим на запасное скачивание.
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
  return { method: 'download' }
}
