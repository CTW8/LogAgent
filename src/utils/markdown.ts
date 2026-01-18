export type MarkdownBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[]; ordered: boolean }
  | { type: 'code'; code: string; lang: string }

export type TextPart = { text: string; href?: string }

export const parseMarkdown = (text: string): MarkdownBlock[] => {
  const blocks: MarkdownBlock[] = []
  const lines = text.split('\n')
  let inCode = false
  let codeLang = ''
  let codeLines: string[] = []
  let listItems: string[] = []
  let listOrdered = false
  let paragraphLines: string[] = []

  const flushParagraph = () => {
    if (!paragraphLines.length) return
    blocks.push({ type: 'paragraph', text: paragraphLines.join(' ') })
    paragraphLines = []
  }

  const flushList = () => {
    if (!listItems.length) return
    blocks.push({ type: 'list', items: listItems, ordered: listOrdered })
    listItems = []
  }

  for (const line of lines) {
    const trimmed = line.trim()

    if (trimmed.startsWith('```')) {
      if (inCode) {
        blocks.push({ type: 'code', code: codeLines.join('\n'), lang: codeLang })
        inCode = false
        codeLang = ''
        codeLines = []
      } else {
        flushParagraph()
        flushList()
        inCode = true
        codeLang = trimmed.slice(3).trim()
      }
      continue
    }

    if (inCode) {
      codeLines.push(line)
      continue
    }

    if (!trimmed) {
      flushParagraph()
      flushList()
      continue
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.*)/)
    if (headingMatch) {
      flushParagraph()
      flushList()
      blocks.push({ type: 'heading', text: headingMatch[1] ?? '' })
      continue
    }

    const orderedMatch = trimmed.match(/^\d+\.\s+(.*)/)
    const unorderedMatch = trimmed.match(/^[*-]\s+(.*)/)
    if (orderedMatch || unorderedMatch) {
      const nextItem = (orderedMatch ?? unorderedMatch)?.[1] ?? trimmed
      const nextOrdered = Boolean(orderedMatch)
      if (listItems.length && listOrdered !== nextOrdered) {
        flushList()
      }
      listOrdered = nextOrdered
      listItems.push(nextItem)
      continue
    }

    flushList()
    paragraphLines.push(trimmed)
  }

  flushParagraph()
  flushList()
  if (inCode) {
    blocks.push({ type: 'code', code: codeLines.join('\n'), lang: codeLang })
  }

  return blocks
}

export const linkify = (text: string): TextPart[] => {
  const parts: TextPart[] = []
  const regex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\bhttps?:\/\/[^\s)]+/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index) })
    }
    if (match[2]) {
      parts.push({ text: match[1] ?? match[2], href: match[2] })
    } else {
      parts.push({ text: match[0], href: match[0] })
    }
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex) })
  }

  return parts
}
