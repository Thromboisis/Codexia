import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { BLUEPRINT_LIMITS, type WikiPage, type WikiTreeNode } from '../types/wiki';

marked.setOptions({
  gfm: true,
  breaks: false,
});

export function generateSafeId(prefix = 'page'): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `${prefix}-${timePart}-${randomPart}`.slice(0, BLUEPRINT_LIMITS.MAX_ID_LEN);
}

export function sanitizeWikiHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ADD_ATTR: [
      'data-wiki-link',
      'data-page-id',
      'data-callout',
      'data-header-bg',
      'colspan',
      'rowspan',
      'colwidth',
      'style',
      'target',
      'rel',
    ],
  }).slice(0, BLUEPRINT_LIMITS.MAX_HTML_LEN);
}

export function extractPlainText(html: string): string {
  if (typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return (doc.body.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, BLUEPRINT_LIMITS.MAX_PLAIN_TEXT_LEN);
  }
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BLUEPRINT_LIMITS.MAX_PLAIN_TEXT_LEN);
}

export function extractLinkedPageIds(html: string): string[] {
  const found = new Set<string>();
  const regex = /data-page-id=["']([a-zA-Z0-9_-]{1,128})["']/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const id = match[1];
    if (BLUEPRINT_LIMITS.ID_PATTERN.test(id)) {
      found.add(id);
      if (found.size >= BLUEPRINT_LIMITS.MAX_LINKED_IDS) break;
    }
  }
  return Array.from(found);
}

export function detectRequestedHeaderColor(instructionOrText: string): string {
  const lower = instructionOrText.toLowerCase();
  if (lower.includes('emerald') || lower.includes('green')) return '#059669';
  if (lower.includes('crimson') || lower.includes('red')) return '#dc2626';
  if (lower.includes('amber') || lower.includes('gold') || lower.includes('orange')) return '#d97706';
  if (lower.includes('slate') || lower.includes('gray') || lower.includes('dark header')) return '#334155';
  if (lower.includes('clear header') || lower.includes('no header color')) return 'clear';
  return '#1a73e8';
}

export function markdownToRichHtml(
  markdown: string,
  pages: WikiPage[],
  headerBgColor = '#1a73e8'
): string {
  const rawHtml = marked.parse(markdown, { async: false }) as string;

  // Replace [[Page Title]] references with interactive TipTap wiki-link spans if matching an existing page
  const pageByTitleLower = new Map<string, WikiPage>();
  for (const p of pages) {
    pageByTitleLower.set(p.title.trim().toLowerCase(), p);
  }

  let enhanced = rawHtml.replace(/\[\[([^\]]+)\]\]/g, (_full, rawTitle: string) => {
    const cleanTitle = rawTitle.trim();
    const match = pageByTitleLower.get(cleanTitle.toLowerCase());
    if (match) {
      return `<span data-wiki-link="true" data-page-id="${match.id}">${escapeHtml(match.title)}</span>`;
    }
    return `<strong>${escapeHtml(cleanTitle)}</strong>`;
  });

  // Wrap table headers with styled royal-blue (or requested) background attributes for TipTap
  enhanced = enhanced.replace(/<th(\s[^>]*)?>/gi, (_tag, attrs = '') => {
    if (headerBgColor === 'clear') {
      return `<th${attrs} data-header-bg="clear">`;
    }
    return `<th${attrs} data-header-bg="${headerBgColor}" style="background-color: ${headerBgColor}; color: #ffffff;">`;
  });

  // Ensure table cells wrap direct text in <p> for crisp TipTap table editing
  enhanced = enhanced.replace(/<(th|td)([^>]*)>([\s\S]*?)<\/\1>/gi, (_m, tag, attrs, inner) => {
    const trimmed = inner.trim();
    if (/^<(p|ul|ol|div|h[1-6])/i.test(trimmed)) {
      return `<${tag}${attrs}>${trimmed}</${tag}>`;
    }
    return `<${tag}${attrs}><p>${trimmed}</p></${tag}>`;
  });

  return sanitizeWikiHtml(enhanced);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPageTree(pages: WikiPage[]): WikiTreeNode[] {
  const byParent = new Map<string, WikiPage[]>();
  const idSet = new Set(pages.map((p) => p.id));

  for (const page of pages) {
    const parentKey = page.parentId && idSet.has(page.parentId) ? page.parentId : '';
    const list = byParent.get(parentKey) || [];
    list.push(page);
    byParent.set(parentKey, list);
  }

  for (const list of byParent.values()) {
    list.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
  }

  const visited = new Set<string>();
  const buildLevel = (parentId: string, depth: number): WikiTreeNode[] => {
    const list = byParent.get(parentId) || [];
    const nodes: WikiTreeNode[] = [];
    for (const page of list) {
      if (visited.has(page.id)) continue;
      visited.add(page.id);
      nodes.push({
        page,
        depth,
        children: buildLevel(page.id, depth + 1),
      });
    }
    return nodes;
  };

  return buildLevel('', 0);
}

export function getPageBreadcrumbs(pageId: string, pages: WikiPage[]): WikiPage[] {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const chain: WikiPage[] = [];
  const seen = new Set<string>();
  let curr = byId.get(pageId);
  while (curr && !seen.has(curr.id)) {
    seen.add(curr.id);
    chain.unshift(curr);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return chain;
}

export function getPagePathString(pageId: string, pages: WikiPage[]): string {
  return getPageBreadcrumbs(pageId, pages)
    .map((p) => p.title)
    .join(' / ');
}

export function getBacklinks(targetPageId: string, pages: WikiPage[]): WikiPage[] {
  return pages
    .filter((p) => p.id !== targetPageId && p.linkedPageIds.includes(targetPageId))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function isDescendant(candidateId: string, ancestorId: string, pages: WikiPage[]): boolean {
  const byId = new Map(pages.map((p) => [p.id, p]));
  let curr = byId.get(candidateId);
  const seen = new Set<string>();
  while (curr && !seen.has(curr.id)) {
    if (curr.id === ancestorId) return true;
    seen.add(curr.id);
    curr = curr.parentId ? byId.get(curr.parentId) : undefined;
  }
  return false;
}

export function htmlToMarkdown(html: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return extractPlainText(html);
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const children = Array.from(el.childNodes).map(walk).join('');

    if (el.hasAttribute('data-wiki-link')) {
      return `[[${el.textContent?.trim() || ''}]]`;
    }

    switch (tag) {
      case 'h1':
        return `\n# ${children.trim()}\n\n`;
      case 'h2':
        return `\n## ${children.trim()}\n\n`;
      case 'h3':
        return `\n### ${children.trim()}\n\n`;
      case 'p':
        return `${children.trim()}\n\n`;
      case 'strong':
      case 'b':
        return `**${children}**`;
      case 'em':
      case 'i':
        return `*${children}*`;
      case 'u':
        return `<u>${children}</u>`;
      case 'code':
        return el.parentElement?.tagName.toLowerCase() === 'pre' ? children : `\`${children}\``;
      case 'pre':
        return `\n\`\`\`\n${children.trim()}\n\`\`\`\n\n`;
      case 'hr':
        return `\n---\n\n`;
      case 'br':
        return `\n`;
      case 'blockquote':
      case 'div':
        if (tag === 'blockquote' || el.hasAttribute('data-callout')) {
          const lines = children
            .trim()
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n');
          return `\n${lines}\n\n`;
        }
        return children;
      case 'ul': {
        const items = Array.from(el.children)
          .map((li) => `- ${walk(li).trim().replace(/\n+/g, ' ')}`)
          .join('\n');
        return `\n${items}\n\n`;
      }
      case 'ol': {
        const items = Array.from(el.children)
          .map((li, i) => `${i + 1}. ${walk(li).trim().replace(/\n+/g, ' ')}`)
          .join('\n');
        return `\n${items}\n\n`;
      }
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr'));
        if (rows.length === 0) return '';
        const matrix = rows.map((tr) =>
          Array.from(tr.children).map((cell) =>
            walk(cell).trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|')
          )
        );
        const colCount = Math.max(...matrix.map((r) => r.length), 1);
        const padded = matrix.map((r) =>
          Array.from({ length: colCount }, (_, i) => r[i] ?? '')
        );
        const header = `| ${padded[0].join(' | ')} |`;
        const sep = `| ${padded[0].map(() => '---').join(' | ')} |`;
        const body = padded
          .slice(1)
          .map((r) => `| ${r.join(' | ')} |`)
          .join('\n');
        return `\n${header}\n${sep}${body ? `\n${body}` : ''}\n\n`;
      }
      default:
        return children;
    }
  };

  return walk(doc.body)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractSuggestedTitleFromMarkdown(markdown: string): string {
  const headingMatch = markdown.match(/^#{1,3}\s+(.+)$/m);
  if (headingMatch && headingMatch[1]) {
    return headingMatch[1].replace(/[*_`[\]]/g, '').trim().slice(0, 120);
  }
  const firstLine = markdown
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('|') && !l.startsWith('>'));
  if (firstLine) {
    return firstLine.replace(/[*_`[\]#-]/g, '').trim().slice(0, 64) || 'New Lore Entry';
  }
  return 'New Lore Entry';
}

export function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
