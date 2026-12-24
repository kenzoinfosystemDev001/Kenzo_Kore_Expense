import React from 'react';

/**
 * A small markdown renderer for assistant answers and reports.
 *
 * It builds React elements rather than HTML, so nothing the model or the report
 * builder produces can inject markup. It covers exactly what the assistant
 * emits: headings, paragraphs, bullet and numbered lists, tables, and inline
 * bold / italic / code.
 */

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;

/** Splits a line into plain text and inline-formatted runs. */
const inline = (text: string, keyPrefix: string): React.ReactNode[] =>
  text
    .split(INLINE)
    .filter(part => part !== '')
    .map((part, i) => {
      const key = `${keyPrefix}-${i}`;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
        return (
          <strong key={key} className="font-semibold text-ink tabular">
            {part.slice(2, -2)}
          </strong>
        );
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
        return (
          <code key={key} className="rounded bg-slate-100 px-1 py-0.5 text-[0.85em] text-navy-700">
            {part.slice(1, -1)}
          </code>
        );
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2)
        return (
          <em key={key} className="italic">
            {part.slice(1, -1)}
          </em>
        );
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });

const isTableRow = (line: string) => line.trim().startsWith('|') && line.trim().endsWith('|');
const isDivider = (line: string) => /^\|[\s:|-]+\|$/.test(line.trim());
const cells = (line: string) =>
  line
    .trim()
    .slice(1, -1)
    .split('|')
    .map(c => c.trim());

/** True when the column holds figures, so it should be right-aligned. */
const numericColumn = (rows: string[][], index: number) =>
  rows.length > 0 &&
  rows.every(r => {
    const v = (r[index] ?? '').trim();
    return v === '' || v === '—' || /^[₹+\-−]?[\d,.\s]+%?$/.test(v) || /^[\d,.]+\s*(days|claims)$/.test(v);
  });

export const Markdown: React.FC<{ source: string; className?: string }> = ({ source, className }) => {
  const lines = (source || '').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Table ------------------------------------------------------------
    if (isTableRow(trimmed) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const head = cells(trimmed);
      i += 2;
      const body: string[][] = [];
      while (i < lines.length && isTableRow(lines[i].trim())) {
        body.push(cells(lines[i]));
        i += 1;
      }
      const alignRight = head.map((_, c) => numericColumn(body, c));
      blocks.push(
        <div key={`t-${i}`} className="my-3 overflow-x-auto rounded-md border border-line">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50">
                {head.map((h, c) => (
                  <th
                    key={c}
                    scope="col"
                    className={`whitespace-nowrap px-3 py-2 font-semibold text-muted ${alignRight[c] ? 'text-right' : 'text-left'}`}
                  >
                    {inline(h, `th-${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, r) => (
                <tr key={r} className="border-t border-line">
                  {row.map((cell, c) => (
                    <td key={c} className={`px-3 py-2 align-top text-ink ${alignRight[c] ? 'text-right tabular' : 'text-left'}`}>
                      {inline(cell, `td-${r}-${c}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings ----------------------------------------------------------
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={`h-${i}`} className="mt-4 mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
          {inline(trimmed.slice(4), `h4-${i}`)}
        </h4>,
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={`h-${i}`} className="mt-4 mb-2 text-base font-semibold text-ink first:mt-0">
          {inline(trimmed.slice(3), `h3-${i}`)}
        </h3>,
      );
      i += 1;
      continue;
    }

    // Bullet list --------------------------------------------------------
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 space-y-1.5 pl-1">
          {items.map((item, n) => (
            <li key={n} className="flex gap-2 text-sm leading-relaxed text-ink">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-teal-600" aria-hidden />
              <span className="min-w-0">{inline(item, `li-${n}`)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Numbered list ------------------------------------------------------
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2 space-y-1.5">
          {items.map((item, n) => (
            <li key={n} className="flex gap-2.5 text-sm leading-relaxed text-ink">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy-50 text-2xs font-semibold text-navy-700">
                {n + 1}
              </span>
              <span className="min-w-0">{inline(item, `oli-${n}`)}</span>
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph ----------------------------------------------------------
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !isTableRow(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('#')
    ) {
      para.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-ink first:mt-0">
        {inline(para.join(' '), `p-${i}`)}
      </p>,
    );
  }

  return <div className={className}>{blocks}</div>;
};
