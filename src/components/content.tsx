import { createElement, Fragment, type ReactNode } from "react";
import katex from "katex";
import { marked, type Token, type Tokens } from "marked";
import type { Registry } from "../engine/registry";

import { contracts } from "./contracts";

function markdown(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index) => {
    const nested = (item: { tokens?: Token[]; text: string }) => item.tokens ? markdown(item.tokens) : item.text;
    let content: ReactNode;
    switch (token.type) {
      case "heading": {
        const heading = token as Tokens.Heading;
        content = createElement(`h${Math.min(6, heading.depth + 1)}`, {}, nested(heading));
        break;
      }
      case "paragraph": content = <p>{nested(token as Tokens.Paragraph)}</p>; break;
      case "strong": content = <strong>{nested(token as Tokens.Strong)}</strong>; break;
      case "em": content = <em>{nested(token as Tokens.Em)}</em>; break;
      case "del": content = <del>{nested(token as Tokens.Del)}</del>; break;
      case "codespan": content = <code>{(token as Tokens.Codespan).text}</code>; break;
      case "code": content = <pre><code>{(token as Tokens.Code).text}</code></pre>; break;
      case "blockquote": content = <blockquote>{markdown((token as Tokens.Blockquote).tokens)}</blockquote>; break;
      case "list": {
        const list = token as Tokens.List;
        const List = list.ordered ? "ol" : "ul";
        content = <List start={typeof list.start === "number" ? list.start : undefined}>
          {list.items.map((item, i) => <li key={i}>{markdown(item.tokens)}</li>)}
        </List>;
        break;
      }
      case "link": content = nested(token as Tokens.Link); break;
      case "image": content = (token as Tokens.Image).text; break;
      case "text": case "escape": content = nested(token as Tokens.Text); break;
      case "hr": content = <hr />; break;
      case "br": content = <br />; break;
      default: content = null;
    }
    return <Fragment key={index}>{content}</Fragment>;
  });
}

export function registerContent(registry: Registry) {
  registry
    .register("text", { ...contracts.text, render: ({ props }) => <p>{props.text}</p> })
    .register("heading", {
      ...contracts.heading, render: ({ props }) => createElement(`h${props.level}`, {}, props.text),
    })
    .register("markdown", {
      ...contracts.markdown, render: ({ props }) => <div className="markdown">{markdown(marked.lexer(props.text))}</div>,
    })
    .register("code", {
      ...contracts.code, render: ({ props }) => <pre aria-label={props.language ? `${props.language} code` : "Code"}><code>{props.text}</code></pre>,
    })
    .register("formula", {
      ...contracts.formula, render: ({ props }) => {
        // Only KaTeX-generated output reaches the HTML sink. Trust and macro expansion are bounded.
        const html = katex.renderToString(props.tex, {
          trust: false, throwOnError: false, maxExpand: 100, maxSize: 6, displayMode: props.display,
        });
        return <div className="formula" dangerouslySetInnerHTML={{ __html: html }} />;
      },
    })
    .register("table", {
      ...contracts.table, render: ({ props }) => <div className="table-wrap"><table><caption>{props.caption}</caption><thead><tr>
        {props.columns.map((column, i) => <th key={i} scope="col">{column}</th>)}
      </tr></thead><tbody>{props.rows.map((row, i) => <tr key={i}>
        {row.map((cell, j) => <td key={j}>{cell}</td>)}
      </tr>)}</tbody></table></div>,
    })
    .register("callout", {
      ...contracts.callout, render: ({ props }) => <aside className={`callout tone-${props.tone}`}>
        {props.title && <strong>{props.title}</strong>}<p>{props.text}</p>
      </aside>,
    })
    .register("divider", { ...contracts.divider, render: () => <hr /> });
}
