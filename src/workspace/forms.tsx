"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { registry } from "../components/registry";
import { Button } from "../components/ui/button";
import { parseDocument, SOURCE_LIMIT } from "../engine/document";
import { Editor } from "../playground/editor";
import { examples } from "../playground/examples";
import type { Folder, Lesson, Revision } from "../server/contracts";
import { request } from "./api";
import { Dialog } from "./dialog";
import { folderPath } from "./library";

export type Management = {
  kind: "create" | "rename" | "move" | "delete";
  folder?: Folder;
  lesson?: Lesson;
};

function FolderOptions({ folders, exclude }: { folders: Folder[]; exclude?: string }) {
  const options = folders.flatMap((folder) => {
    const path = folderPath(folders, folder.id);
    if (path.some((node) => node.id === exclude)) return [];
    return [{ id: folder.id, label: path.map((item) => item.name).join(" / ") }];
  }).sort((a, b) => a.label.localeCompare(b.label));
  return <><option value="">Workspace root</option>
    {options.map((folder) => <option value={folder.id} key={folder.id}>{folder.label}</option>)}</>;
}

export function ManageItem({ task, folders, parentId, close, saved }: {
  task: Management; folders: Folder[]; parentId: string | null; close: () => void;
  saved: (lesson?: Lesson) => Promise<void>;
}) {
  const { kind, folder, lesson } = task;
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const itemTitle = lesson?.title ?? folder?.name ?? "";
  const heading = kind === "create" ? "New folder" : `${kind[0].toUpperCase()}${kind.slice(1)} ${lesson?.kind ?? "folder"}`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const destination = data.get("destination") || null;
    setProblem("");
    setBusy(true);
    try {
      let changed: Lesson | undefined;
      if (kind === "create") await request("create-folder", { name: data.get("name"), parentId: destination });
      if (folder) {
        if (kind === "rename") await request("rename-folder", { id: folder.id, name: data.get("name") });
        if (kind === "move") await request("move-folder", { id: folder.id, parentId: destination });
        if (kind === "delete") await request("delete-folder", { id: folder.id, confirmation });
      }
      if (lesson) {
        const expected = { id: lesson.id, expectedVersion: lesson.version };
        if (kind === "rename") changed = await request("update-lesson", { ...expected, title: data.get("name") });
        if (kind === "move") changed = await request("move-lesson", { ...expected, folderId: destination });
        if (kind === "delete") await request("delete-lesson", { ...expected, confirmation });
      }
      await saved(changed);
      close();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Dialog title={heading} close={close}>
    <form className="stack" onSubmit={submit}>
      {(kind === "create" || kind === "rename") && <label className="control">Name
        <input type="text" name="name" required maxLength={120} defaultValue={itemTitle} />
      </label>}
      {(kind === "create" || kind === "move") && <label className="control">{kind === "create" ? "Parent folder" : "Destination"}
        <select name="destination" defaultValue={folder?.parentId ?? lesson?.folderId ?? (kind === "create" ? parentId : "") ?? ""}>
          <FolderOptions folders={folders} exclude={folder?.id} />
        </select>
      </label>}
      {kind === "delete" && <>
        <p>{lesson ? `The ${lesson.kind}, its revisions and progress will be permanently deleted.` : "Only empty folders can be deleted."}</p>
        <label className="control">Type “{itemTitle}” to confirm
          <input type="text" value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} required />
        </label>
      </>}
      {problem && <p role="alert" className="form-error">{problem}</p>}
      <Button type="submit" className={kind === "delete" ? "delete-button" : undefined}
        disabled={busy || kind === "delete" && confirmation !== itemTitle}>
        {busy ? "Saving…" : heading}
      </Button>
    </form>
  </Dialog>;
}

const newSource = JSON.stringify({
  version: 1, metadata: { id: "new_lesson", title: "New lesson" },
  root: { type: "text", props: { text: "Write your lesson here." } },
}, null, 2);

const newTrackerSource = JSON.stringify({
  version: 1, metadata: { id: "new_tracker", title: "New tracker" },
  root: { type: "progressTracker", id: "my-tracker", props: {
    title: "My tracker", groups: [{ id: "group", title: "Checklist", items: [{ id: "first-item", label: "First item" }] }],
  } },
}, null, 2);

export function LessonEditor({ lesson, trackerOnly = false, folders, parentId, close, saved }: {
  lesson?: Lesson; trackerOnly?: boolean; folders: Folder[]; parentId: string | null; close: () => void; saved: (lesson: Lesson) => Promise<void>;
}) {
  const blank = trackerOnly ? newTrackerSource : newSource;
  const [source, setSource] = useState(lesson?.source ?? blank);
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [description, setDescription] = useState(lesson?.description ?? "");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const importSequence = useRef(0);
  const parsed = useMemo(() => parseDocument(source, registry), [source]);
  const isTracker = parsed.document?.root.type === "progressTracker";
  const entity = trackerOnly || isTracker ? "tracker" : "lesson";
  const eligible = !!parsed.document && (!trackerOnly || isTracker);

  function template(text: string) {
    setSource(text);
    if (lesson) return;
    const result = parseDocument(text, registry);
    if (result.document) {
      setTitle(result.document.metadata.title);
      setDescription(result.document.metadata.description ?? "");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible) return;
    const folderId = new FormData(event.currentTarget).get("folder") || null;
    setProblem("");
    setBusy(true);
    try {
      const data = { title, description, source };
      const changed = lesson
        ? await request("update-lesson", { ...data, id: lesson.id, expectedVersion: lesson.version })
        : await request("create-lesson", { ...data, folderId });
      await saved(changed);
      close();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <Dialog title={`${lesson ? "Edit" : "New"} ${entity}`} close={close} wide>
    <form className="stack" onSubmit={submit}>
      <div className="editor-fields">
        <label className="control">Title
          <input type="text" required maxLength={120} value={title} onChange={(event) => setTitle(event.currentTarget.value)} />
        </label>
        {!lesson && <label className="control">Folder<select name="folder" defaultValue={parentId ?? ""}>
          <FolderOptions folders={folders} />
        </select></label>}
      </div>
      <label className="control">Description
        <input type="text" maxLength={500} value={description} onChange={(event) => setDescription(event.currentTarget.value)} />
      </label>
      <div className="editor-commands">
        {!lesson && <label className="control">Start from
          <select defaultValue="" onChange={(event) => {
            importSequence.current++;
            const selected = event.currentTarget.value;
            template(selected === "" ? blank : JSON.stringify(examples[Number(selected)].document, null, 2));
          }}>
            <option value="">Blank {trackerOnly ? "tracker" : "lesson"}</option>
            {examples.map((example, index) => (!trackerOnly || example.document.root.type === "progressTracker") &&
              <option key={example.document.metadata.id} value={index}>{example.title}</option>)}
          </select>
        </label>}
        <div className="lesson-row">
          <Button variant="outline" onClick={() => upload.current?.click()}>Import JSON</Button>
          <Button variant="ghost" onClick={() => {
            try {
              const next = JSON.stringify(JSON.parse(source), null, 2);
              if (next.length > SOURCE_LIMIT) throw new Error("Too long");
              importSequence.current++;
              setSource(next);
              setProblem("");
            } catch { setProblem("Formatting requires valid JSON within the source limit."); }
          }}>Format</Button>
        </div>
        <input ref={upload} type="file" accept=".json,application/json" hidden onChange={async (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          const operation = ++importSequence.current;
          try {
            if (file.size > SOURCE_LIMIT * 4) throw new Error("The file is too large.");
            const text = await file.text();
            if (operation !== importSequence.current) return;
            if (text.length > SOURCE_LIMIT) throw new Error("The file exceeds the source limit.");
            setProblem("");
            template(text);
          } catch (error) { if (operation === importSequence.current) setProblem((error as Error).message); }
        }} />
      </div>
      <div className="workspace-json-editor">
        <Editor value={source} onChange={(text) => { importSequence.current++; setSource(text); }}
          invalid={!!parsed.errors} maxLength={SOURCE_LIMIT} />
      </div>
      {parsed.errors && <ul id="draft-errors" className="form-error" role="alert">{parsed.errors.map((message, i) =>
        <li key={i}>{message}</li>)}</ul>}
      {trackerOnly && parsed.document && !isTracker && <p className="form-error" role="alert">A standalone tracker uses progressTracker as the root component.</p>}
      {problem && <p className="form-error" role="alert">{problem}</p>}
      <Button type="submit" disabled={busy || !eligible}>{busy ? "Saving…" : `Save ${entity}`}</Button>
    </form>
  </Dialog>;
}

export function Revisions({ lesson, close, restored }: {
  lesson: Lesson; close: () => void; restored: (lesson: Lesson) => Promise<void>;
}) {
  const [loaded, setLoaded] = useState(false);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    void request("revisions", { id: lesson.id }, controller.signal).then((rows) => {
      setRevisions(rows);
      setMore(rows.length === 100);
      setLoaded(true);
      setBusy(false);
    }, (error: Error) => {
      if (controller.signal.aborted) return;
      setProblem(error.message);
      setBusy(false);
    });
    return () => controller.abort();
  }, [lesson.id]);

  async function load(offset: number) {
    setBusy(true);
    setProblem("");
    try {
      const rows = await request("revisions", { id: lesson.id, offset });
      setRevisions((prior) => [...prior, ...rows]);
      setMore(rows.length === 100);
      setLoaded(true);
    } catch (error) { setProblem((error as Error).message); }
    finally { setBusy(false); }
  }

  return <Dialog title="Revision history" close={close}>
    <div className="stack">
      {!loaded && <Button variant="outline" disabled={busy} onClick={() => void load(0)}>{busy ? "Loading…" : "Load revisions"}</Button>}
      {loaded && <ul className="credentials-list">{revisions.map((revision) => <li key={revision.version}>
        <div><strong>Version {revision.version} · {revision.title}</strong>
          <small>{new Date(revision.createdAt).toLocaleString()}</small></div>
        {revision.version === lesson.version ? <span>Current</span> :
          <Button variant="outline" disabled={busy} onClick={async () => {
            if (!window.confirm(`Restore version ${revision.version} as a new version?`)) return;
            setBusy(true);
            setProblem("");
            try {
              const changed = await request("restore", { id: lesson.id, expectedVersion: lesson.version, fromVersion: revision.version });
              await restored(changed);
              close();
            } catch (error) { setProblem((error as Error).message); }
            finally { setBusy(false); }
          }}>Restore</Button>}
      </li>)}</ul>}
      {more && <Button variant="ghost" disabled={busy} onClick={() => void load(revisions.length)}>Load more</Button>}
      {problem && <p className="form-error" role="alert">{problem}</p>}
    </div>
  </Dialog>;
}
