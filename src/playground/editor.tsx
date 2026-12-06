"use client";

import { useRef } from "react";

const tokens = /"(?:[^"\\]|\\.)*"(?=\s*:)|"(?:[^"\\]|\\.)*"|-?\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b|\b(?:true|false|null)\b/gi;

function highlight(line: string) {
  const pieces = [];
  let start = 0;
  for (const match of line.matchAll(tokens)) {
    const index = match.index!;
    const value = match[0];
    pieces.push(line.slice(start, index));
    const kind = value.startsWith('"') ? (/^\s*:/.test(line.slice(index + value.length)) ? "key" : "string") : "literal";
    pieces.push(<span className={`syntax-${kind}`} key={index}>{value}</span>);
    start = index + value.length;
  }
  pieces.push(line.slice(start));
  return pieces;
}

export function Editor({ value, onChange, invalid, maxLength }: {
  value: string; onChange: (text: string) => void; invalid: boolean; maxLength: number;
}) {
  const numbers = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLPreElement>(null);
  const lines = value.split("\n");
  const highlightDraft = lines.length <= 2500 && value.length <= 120_000;
  return <div className={`editor-body${highlightDraft ? "" : " editor-plain"}`}>
    {highlightDraft && <div className="line-numbers" aria-hidden="true" ref={numbers}>
      {lines.map((_, i) => <div key={i}>{i + 1}</div>)}
    </div>}
    <div className="editor-text">
      {highlightDraft && <pre aria-hidden="true" ref={backdrop}>{lines.map((line, i) => <div key={i}>{highlight(line)}{"\n"}</div>)}</pre>}
      <textarea aria-label="JSON document" aria-invalid={invalid} aria-describedby={invalid ? "draft-errors" : undefined}
        spellCheck={false} autoCapitalize="off" autoComplete="off" wrap="off" maxLength={maxLength}
        value={value} onChange={(event) => onChange(event.currentTarget.value)}
        onScroll={(event) => {
          const { scrollTop, scrollLeft } = event.currentTarget;
          if (numbers.current) numbers.current.scrollTop = scrollTop;
          if (backdrop.current) {
            backdrop.current.scrollTop = scrollTop;
            backdrop.current.scrollLeft = scrollLeft;
          }
        }} />
    </div>
  </div>;
}
