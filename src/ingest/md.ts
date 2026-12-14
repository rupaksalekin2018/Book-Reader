import { marked, type Token, type Tokens } from 'marked';
import type { BookDoc } from '../model/book';
import { ChapterBuilder } from './common';

function plain(tokens: Token[] | undefined, fallback: string): string {
  if (!tokens) return fallback;
  return tokens
    .map((t) => {
      const tt = t as Tokens.Generic;
      if (tt.tokens) return plain(tt.tokens as Token[], tt.text ?? '');
      if (t.type === 'br') return ' ';
      return tt.text ?? tt.raw ?? '';
    })
    .join('');
}

export function parseMarkdown(src: string, title: string): BookDoc {
  const b = new ChapterBuilder(2);
  const walk = (tokens: Token[]) => {
    for (const t of tokens) {
      switch (t.type) {
        case 'heading': {
          const h = t as Tokens.Heading;
          b.add({ type: 'heading', level: h.depth, text: plain(h.tokens, h.text) });
          break;
        }
        case 'paragraph': {
          const p = t as Tokens.Paragraph;
          b.add({ type: 'paragraph', text: plain(p.tokens, p.text) });
          break;
        }
        case 'list':
          for (const item of (t as Tokens.List).items) b.add({ type: 'list', text: plain(item.tokens, item.text) });
          break;
        case 'blockquote':
          b.add({ type: 'quote', text: plain((t as Tokens.Blockquote).tokens, (t as Tokens.Blockquote).text) });
          break;
        case 'code':
          b.add({ type: 'code', text: (t as Tokens.Code).text, lang: (t as Tokens.Code).lang?.trim().split(/\s/)[0] || undefined });
          break;
        case 'table': {
          const tb = t as Tokens.Table;
          for (const row of tb.rows) b.add({ type: 'paragraph', text: row.map((c) => c.text).join(', ') });
          break;
        }
        case 'html':
        case 'text':
          b.add({ type: 'paragraph', text: (t as Tokens.Text).text.replace(/<[^>]+>/g, ' ') });
          break;
      }
    }
  };
  walk(marked.lexer(src));
  const h1 = b.chapters[0]?.blocks.find((x) => x.type === 'heading');
  return { title: h1?.text || title, chapters: b.chapters };
}
