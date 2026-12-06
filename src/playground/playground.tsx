"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { registry } from "../components/registry";
import { Button } from "../components/ui/button";
import { parseDocument, SOURCE_LIMIT, type Document } from "../engine/document";
import { DocumentRenderer } from "../engine/renderer";
import { createSession } from "../engine/session";
import { Editor } from "./editor";
import { examples } from "./examples";
import { Icon } from "./icons";

const sourceOf = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const initialSource = sourceOf(examples[0].document);

function LessonSession({ document, inspect }: { document: Document; inspect: boolean }) {
  const [session] = useState(() => createSession(document));
  return <DocumentRenderer document={document} registry={registry} session={session} inspect={inspect} />;
}

export default function Playground() {
  const [source, setSource] = useState(initialSource);
  const [selected, setSelected] = useState(0);
  const [fileName, setFileName] = useState(`${examples[0].document.metadata.id}.json`);
  const [resetCount, setResetCount] = useState(0);
  const [inspect, setInspect] = useState(false);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const importId = useRef(0);
  const parsed = useMemo(() => parseDocument(source, registry), [source]);
  const canonical = parsed.document ? JSON.stringify(parsed.document) : "";
  const [preview, setPreview] = useState(() => ({ document: parsed.document, canonical, revision: 0 }));
  if (parsed.document && canonical !== preview.canonical) {
    setPreview({ document: parsed.document, canonical, revision: preview.revision + 1 });
  }

  function changeSource(next: string) {
    importId.current++;
    setNotice("");
    setSource(next);
  }

  function selectExample(index: number) {
    const example = examples[index];
    setSelected(index);
    setFileName(`${example.document.metadata.id}.json`);
    changeSource(sourceOf(example.document));
    setResetCount((count) => count + 1);
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const operation = ++importId.current;
    if (file.size > SOURCE_LIMIT * 4) {
      setNotice("The file is too large for the JSON editor.");
      return;
    }
    try {
      const contents = await file.text();
      if (operation !== importId.current) return;
      if (contents.length > SOURCE_LIMIT) {
        setNotice("The file exceeds the editor’s 256,000-character limit.");
        return;
      }
      setSelected(-1);
      setFileName(file.name);
      changeSource(contents);
      if (parseDocument(contents, registry).document) setResetCount((count) => count + 1);
    } catch {
      if (operation === importId.current) setNotice("The selected file could not be read.");
    }
  }

  function format() {
    try {
      const next = sourceOf(JSON.parse(source));
      if (next.length > SOURCE_LIMIT) {
        setNotice("Formatted JSON would exceed the editor’s character limit.");
        return;
      }
      changeSource(next);
      setNotice("JSON formatted.");
    } catch {
      setNotice("Fix the JSON syntax before formatting.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([source], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName.toLowerCase().endsWith(".json") ? fileName : `${fileName}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="app-shell">
    <header className="app-header playground-header">
      <div className="brand"><span className="brand-mark"><Icon name="logo" size={22} /></span>
        <span>Lesson Lab</span><span className="brand-tag">JSON playground</span>
      </div>
      <div className="file-actions">
        <Button asChild variant="ghost"><Link href="/workspace" aria-label="Workspace"><Icon name="book" size={16} /><span className="workspace-link-text">Workspace</span></Link></Button>
        <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importFile} />
        <Button variant="outline" onClick={() => fileInput.current?.click()}><Icon name="import" size={16} /> Import<span className="action-extra"> JSON</span></Button>
        <Button onClick={download} disabled={!parsed.document}><Icon name="export" size={16} /> Export<span className="action-extra"> JSON</span></Button>
      </div>
    </header>
    <div className="app-body">
      <aside className="sidebar">
        <nav aria-labelledby="examples-heading">
          <h2 id="examples-heading"><Icon name="book" size={15} /> Example lessons</h2>
          {examples.map((option, i) => <button className="lesson-link" type="button" key={option.document.metadata.id}
            aria-current={i === selected ? "true" : undefined} onClick={() => selectExample(i)}>
            <span className="lesson-icon"><Icon name={option.icon} size={17} /></span>
            <span><strong>{option.title}</strong><small>{option.category}</small></span>
          </button>)}
        </nav>
        <div className="sidebar-footer"><span className="status-dot" /> Document schema v1</div>
      </aside>
      <main className="workspace">
        <div className="workspace-title">
          <h1>Lesson playground</h1>
          <p>Edit the JSON and see the lesson update as you type.</p>
        </div>
        <div className="workspace-grid">
          <section className="panel source-panel" aria-labelledby="source-heading">
            <div className="panel-toolbar">
              <h2 id="source-heading"><Icon name="code" size={18} /> JSON editor</h2>
              <Button variant="ghost" onClick={format}><Icon name="format" size={15} /> Format</Button>
            </div>
            <div className="filename" title={fileName}>{fileName}</div>
            <Editor value={source} onChange={changeSource} invalid={!!parsed.errors} maxLength={SOURCE_LIMIT} />
            {parsed.errors && <div className="draft-errors" role="alert" id="draft-errors">
              <strong>Document errors</strong><ul>{parsed.errors.map((error, i) => <li key={i}>{error}</li>)}</ul>
            </div>}
            <div className="editor-footer">
              <span className={parsed.errors ? "invalid" : "valid"} role="status">
                {parsed.errors ? `${parsed.errors.length} validation issue${parsed.errors.length === 1 ? "" : "s"}` :
                  <><Icon name="check" size={15} /> Valid JSON document</>}
              </span>
              <span>{source.replace(/\n$/, "").split("\n").length} lines</span>
            </div>
          </section>
          <section className="panel preview-panel" aria-labelledby="preview-heading">
            <div className="panel-toolbar">
              <h2 id="preview-heading"><Icon name="monitor" size={18} /> Live preview</h2>
              <div className="preview-actions">
                <Button variant="ghost" aria-pressed={inspect} onClick={() => setInspect((value) => !value)}>State</Button>
                <Button variant="ghost" title="Reset preview state" onClick={() => setResetCount((count) => count + 1)}>
                  <Icon name="reset" size={15} /> Reset
                </Button>
              </div>
            </div>
            <div className="preview-body">
              {parsed.errors && preview.document && <p className="preview-stale">Showing the last valid document.</p>}
              {preview.document && <>
                <header className="lesson-header"><h2>{preview.document.metadata.title}</h2>
                  {preview.document.metadata.description && <p>{preview.document.metadata.description}</p>}</header>
                <LessonSession key={`${preview.revision}-${resetCount}`} document={preview.document} inspect={inspect} />
              </>}
            </div>
          </section>
        </div>
        <p className="notice" role="status">{notice}</p>
      </main>
    </div>
  </div>;
}
