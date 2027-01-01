import { copy } from '@/lib/copy';
import { lightColors, type ThemeColors } from '@/theme';

import type { Paper } from './noteStore';

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const checkItem = (text: string, done = false) => `<li role="checkbox" aria-checked="${done}">${text || '<br>'}</li>`;

// Plain text, from a template or the AI, to note HTML. Everything is escaped, so text can never become markup.
export function textToHtml(text: string): string {
  const out: string[] = [];
  let list: { open: string; close: string; items: string[] } | null = null;
  const closeList = () => {
    if (list) out.push(list.open + list.items.join('') + list.close);
    list = null;
  };
  const add = (open: string, close: string, item: string) => {
    if (list?.open !== open) {
      closeList();
      list = { open, close, items: [] };
    }
    list!.items.push(item);
  };
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = escapeHtml(raw.trim().replace(/\*\*/g, ''));
    const check = /^[-*•]?\s*\[([ xX]?)\]\s*(.*)$/.exec(line);
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const number = /^\d+[.)]\s+(.*)$/.exec(line);
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (check) add('<ul class="check">', '</ul>', checkItem(check[2], check[1].toLowerCase() === 'x'));
    else if (bullet) add('<ul>', '</ul>', `<li>${bullet[1]}</li>`);
    else if (number) add('<ol>', '</ol>', `<li>${number[1]}</li>`);
    else {
      closeList();
      if (heading) out.push(heading[1].length === 1 ? `<h1>${heading[2]}</h1>` : `<h2>${heading[2]}</h2>`);
      else out.push(`<div>${line || '<br>'}</div>`);
    }
  }
  closeList();
  return out.join('');
}

export const TEMPLATES = ['blank', 'meeting', 'todo', 'journal', 'study'] as const;
export type Template = (typeof TEMPLATES)[number];

export const templatePaper: Record<Template, Paper> = {
  blank: 'blank',
  meeting: 'lined',
  todo: 'blank',
  journal: 'lined',
  study: 'grid',
};

const LINE = 28;

const PAPER: Record<Paper, (ink: string) => string> = {
  blank: () => 'none',
  lined: (ink) => `linear-gradient(transparent ${LINE - 1}px, ${ink} ${LINE - 1}px)`,
  grid: (ink) =>
    `linear-gradient(transparent ${LINE - 1}px, ${ink} ${LINE - 1}px), ` +
    `linear-gradient(90deg, transparent ${LINE - 1}px, ${ink} ${LINE - 1}px)`,
  dotted: (ink) => `radial-gradient(circle at 50% 50%, ${ink} 1.5px, transparent 2px)`,
};

// Shared by the editor and the PDF, so both look the same.
export function noteCss(paper: Paper, colors: ThemeColors): string {
  return `
#note { color: ${colors.text}; background-color: ${colors.surface}; background-image: ${PAPER[paper](colors.border)};
  background-size: ${LINE}px ${LINE}px; background-attachment: local; font: 17px/${LINE}px sans-serif;
  padding: 0 20px ${LINE * 3}px; overflow-wrap: break-word; }
#note h1, #note h2, #note div, #note ul, #note ol { margin: 0; }
#note h1 { font-size: 26px; line-height: ${LINE * 2}px; }
#note h2 { font-size: 20px; line-height: ${LINE}px; }
#note ul, #note ol { padding-left: 32px; }
#note ul.check { list-style: none; padding-left: 0; }
#note ul.check > li { position: relative; padding-left: 36px; }
#note ul.check > li::before { content: ''; box-sizing: border-box; position: absolute; left: 4px; top: 3px; width: 22px;
  height: 22px; border: 2px solid ${colors.borderStrong}; border-radius: 6px; background: ${colors.surface}; }
#note ul.check > li[aria-checked=true] { color: ${colors.textMuted}; text-decoration: line-through; }
#note ul.check > li[aria-checked=true]::before { content: '\\2713'; color: ${colors.onAccent}; font: bold 15px/18px sans-serif;
  text-align: center; background: ${colors.accent}; border-color: ${colors.accent}; }
#note img { display: block; max-width: 100%; height: auto; margin: 4px 0; border-radius: 8px; }
#note font[size="1"] { font-size: 12px; } #note font[size="2"] { font-size: 14px; } #note font[size="4"] { font-size: 21px; }
#note font[size="5"] { font-size: 26px; } #note font[size="6"] { font-size: 32px; } #note font[size="7"] { font-size: 40px; }
`;
}

// Always the light colors: paper is white.
export function pdfPage(title: string, paper: Paper, html: string): string {
  const heading = escapeHtml(title.trim() || copy.notes.untitled);
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<style>@page { margin: 36px; } body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
${noteCss(paper, { ...lightColors, surface: '#FFFFFF' })}
#note { padding: 0; } #note img, #note li { break-inside: avoid; }</style></head>
<body><div id="note"><h1>${heading}</h1>${html}</div></body></html>`;
}
