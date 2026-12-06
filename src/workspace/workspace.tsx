"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Icon } from "../playground/icons";
import type { Folder, Lesson, LessonSummary, User } from "../server/contracts";
import { AuthForm, Settings } from "./account";
import { exportLesson, type LibraryData, RequestError, request } from "./api";
import { LessonEditor, ManageItem, type Management, Revisions } from "./forms";
import { folderPath } from "./library";
import { LessonReader } from "./lesson-reader";

type Opened = Awaited<ReturnType<typeof request<"open-lesson">>>;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

function WorkspaceHeader({ user, settings }: { user?: User; settings?: () => void }) {
  return <header className="app-header workspace-header">
    <div className="brand"><span className="brand-mark"><Icon name="book" size={20} /></span><span>Learning Workspace</span></div>
    <div className="file-actions">
      <Button asChild variant="ghost"><Link href="/"><Icon name="code" size={16} /> JSON playground</Link></Button>
      {user && <Button variant="outline" onClick={settings}><Icon name="user" size={16} /> <span className="account-name">{user.displayName}</span><span className="sr-only"> Account settings</span></Button>}
    </div>
  </header>;
}

export default function Workspace({ initialLesson }: { initialLesson?: string }) {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void request("account", {}, controller.signal).then(setUser, (error: Error) => {
      if (controller.signal.aborted) return;
      if (!(error instanceof RequestError) || error.status !== 401) setError(error.message);
      setUser(null);
    });
    return () => controller.abort();
  }, []);

  if (user) return <Library key={user.id} user={user} initialLesson={initialLesson} signOut={() => setUser(null)} />;
  return <div className="app-shell">
    <WorkspaceHeader />
    {user === undefined ? <p className="workspace-loading" role="status">Loading workspace…</p> : <>
      {error && <p className="workspace-loading form-error" role="alert">{error}</p>}
      <AuthForm onSignIn={(account) => { setError(""); setUser(account); }} />
    </>}
  </div>;
}

function Library({ user, initialLesson, signOut }: { user: User; initialLesson?: string; signOut: () => void }) {
  const [data, setData] = useState<LibraryData>({ folders: [], lessons: [], recent: [], matchingFolders: [] });
  const [searchData, setSearchData] = useState<LibraryData>();
  const [more, setMore] = useState(false);
  const [pending, setPending] = useState(true);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [task, setTask] = useState<Management>();
  const [editor, setEditor] = useState<"new" | "tracker" | "edit">();
  const [showSettings, setShowSettings] = useState(false);
  const [showRevisions, setShowRevisions] = useState(false);
  const flushRef = useRef<(() => Promise<void>) | null>(null);
  const openSequence = useRef(0);
  const librarySequence = useRef(0);

  function report(error: unknown) {
    setProblem((error as Error).message);
  }

  async function refresh(offset = 0) {
    const sequence = ++librarySequence.current;
    try {
      const value = await request("library", { offset });
      if (sequence !== librarySequence.current) return;
      setData((prior) => offset ? { ...value, lessons: [...prior.lessons, ...value.lessons] } : value);
      setMore(value.lessons.length === 200);
      if (query) setQuery("");
      return value;
    } catch (error) {
      if (sequence === librarySequence.current) report(error);
    } finally { if (sequence === librarySequence.current) setPending(false); }
  }

  function expandPath(path: Folder[]) {
    setExpanded((prior) => new Set([...prior, ...path.map((item) => item.id)]));
  }

  async function loadLesson(id: string, folders: Folder[] = data.folders) {
    const sequence = ++openSequence.current;
    setLoadingLesson(true);
    try {
      const result = await request("open-lesson", { id });
      if (sequence !== openSequence.current) return;
      setOpened(result);
      setFolder(result.lesson.folderId);
      expandPath(folderPath(folders, result.lesson.folderId));
      setData((prior) => ({
        ...prior, recent: [result.lesson, ...prior.recent.filter((entry) => entry.id !== id)].slice(0, 10),
      }));
    } catch (error) {
      if (sequence === openSequence.current) {
        setOpened(undefined);
        report(error);
      }
    } finally {
      if (sequence === openSequence.current) setLoadingLesson(false);
    }
  }

  function setPath(id?: string) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("lesson", id);
    else url.searchParams.delete("lesson");
    if (url.href !== window.location.href) window.history.pushState(null, "", url);
  }

  async function navigate(id: string | null, toFolder?: string | null, history = true) {
    setProblem("");
    try { await flushRef.current?.(); } catch (error) { report(error); return; }
    if (history) setPath(id ?? undefined);
    if (id) await loadLesson(id);
    else {
      openSequence.current++;
      setLoadingLesson(false);
      setOpened(undefined);
      setFolder(toFolder ?? null);
    }
  }

  useEffect(() => {
    let active = true;
    const start = new URLSearchParams(window.location.search).get("lesson") ?? initialLesson;
    void refresh().then((value) => {
      if (active && start && UUID.test(start)) void loadLesson(start, value?.folders ?? []);
    });
    return () => { active = false; openSequence.current++; librarySequence.current++; };
    // A library starts one route load per authenticated mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const pop = () => {
      const id = new URLSearchParams(window.location.search).get("lesson");
      void navigate(id && UUID.test(id) ? id : null, null, false);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  });

  useEffect(() => {
    setSearchData(undefined);
    const cleaned = query.trim();
    if (!cleaned) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void request("library", { query: cleaned }, controller.signal).then(setSearchData, (error: Error) => {
        if (!controller.signal.aborted) report(error);
      });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);

  const { folders, lessons, recent } = data;
  const activeFolder = folders.find((entry) => entry.id === folder);
  const trail = folderPath(folders, opened?.lesson.folderId ?? folder);
  const { children, pages } = useMemo(() => {
    const children = new Map<string | null, Folder[]>();
    const pages = new Map<string | null, LessonSummary[]>();
    for (const folder of folders) children.set(folder.parentId, [...(children.get(folder.parentId) ?? []), folder]);
    for (const lesson of lessons) pages.set(lesson.folderId, [...(pages.get(lesson.folderId) ?? []), lesson]);
    return { children, pages };
  }, [folders, lessons]);

  async function afterSave(lesson?: Lesson) {
    setProblem("");
    const loaded = await refresh();
    if (lesson) {
      setPath(lesson.id);
      await loadLesson(lesson.id, loaded?.folders ?? folders);
      setNotice(lesson.kind === "tracker" ? "" : "Lesson saved.");
    } else if (task?.kind === "delete") {
      if (task.lesson) await navigate(null, task.lesson.folderId);
      if (task.folder?.id === folder) await navigate(null, task.folder?.parentId);
    }
  }

  async function showAction(next: () => void) {
    setProblem("");
    try {
      await flushRef.current?.();
      next();
    } catch (error) { report(error); }
  }

  function tree(parentId: string | null) {
    return <ul className={parentId ? "folder-children" : "tree-root"}>
      {children.get(parentId)?.map((entry) => {
        const open = expanded.has(entry.id);
        return <li key={entry.id}>
          <div className={`tree-item${folder === entry.id && !opened ? " current-folder" : ""}`}>
            <button type="button" className="tree-toggle" aria-label={`${open ? "Collapse" : "Expand"} ${entry.name}`}
              aria-expanded={open} onClick={() => setExpanded((prior) => {
                const next = new Set(prior);
                if (next.has(entry.id)) next.delete(entry.id);
                else next.add(entry.id);
                return next;
              })}><Icon name="chevron" size={14} /></button>
            <button className="tree-link" type="button" onClick={() => {
              expandPath(folderPath(folders, entry.id));
              void navigate(null, entry.id);
            }}><Icon name="folder" size={17} /><span>{entry.name}</span></button>
            <details className="tree-menu">
              <summary aria-label={`Manage ${entry.name}`}><Icon name="more" size={15} /></summary>
              <div>{(["rename", "move", "delete"] as const).map((kind) => <button type="button" key={kind}
                onClick={(event) => {
                  event.currentTarget.closest("details")?.removeAttribute("open");
                  setTask({ kind, folder: entry });
                }}>{kind[0].toUpperCase() + kind.slice(1)} folder</button>)}</div>
            </details>
          </div>
          {open && tree(entry.id)}
        </li>;
      })}
      {pages.get(parentId)?.map((item) => <li key={item.id}>
        <button type="button" className="tree-link tree-lesson" aria-current={opened?.lesson.id === item.id ? "page" : undefined}
          onClick={() => void navigate(item.id)}><Icon name={item.kind === "tracker" ? "check" : "file"} size={16} /><span>{item.title}</span></button>
      </li>)}
    </ul>;
  }

  const active = opened?.lesson;
  const activeKind = active?.kind ?? "lesson";
  return <div className="app-shell persistent-shell">
    <WorkspaceHeader user={user} settings={() => void showAction(() => setShowSettings(true))} />
    <div className="library-layout">
      <aside className="library-sidebar" aria-label="Workspace navigation">
        <label className="library-search"><Icon name="search" size={17} />
          <span className="sr-only">Search lessons and folders</span>
          <input value={query} onChange={(event) => setQuery(event.currentTarget.value)} type="search" maxLength={120}
            placeholder="Search workspace" />
        </label>
        <div className="sidebar-caption"><h2>My folders</h2><Button variant="ghost" aria-label="New folder"
          onClick={() => setTask({ kind: "create" })}><Icon name="plus" size={17} /></Button></div>
        <nav aria-label="Folders and lessons">
          {query.trim() ? <div className="search-results stack">
            {!searchData && <p role="status">Searching…</p>}
            {searchData && !searchData.lessons.length && !searchData.matchingFolders.length && <p>No matches.</p>}
            {searchData?.matchingFolders.map((entry) => <button key={entry.id} type="button" className="tree-link"
              onClick={() => { setQuery(""); expandPath(folderPath(folders, entry.id)); void navigate(null, entry.id); }}>
              <Icon name="folder" size={17} /><span>{folderPath(folders, entry.id).map(({ name }) => name).join(" / ")}</span>
            </button>)}
            {searchData?.lessons.map((item) => <button key={item.id} type="button" className="tree-link"
              onClick={() => { setQuery(""); void navigate(item.id); }}><Icon name={item.kind === "tracker" ? "check" : "file"} size={16} /><span>{item.title}</span></button>)}
            {searchData?.lessons.length === 200 && <p>Showing the first 200 results. Refine your search to narrow the list.</p>}
          </div> : <>
            {pending ? <p role="status" className="sidebar-note">Loading folders…</p> : tree(null)}
            {more && <Button variant="ghost" onClick={() => void refresh(lessons.length)}>Load more lessons</Button>}
          </>}
        </nav>
        <div className="library-actions">
          <Button variant="outline" onClick={() => void showAction(() => setEditor("new"))}><Icon name="plus" size={15} /> New lesson</Button>
          <Button variant="outline" onClick={() => void showAction(() => setEditor("tracker"))}><Icon name="plus" size={15} /> New tracker</Button>
        </div>
        {recent.length > 0 && <nav className="library-recent" aria-labelledby="recent-heading">
          <h2 id="recent-heading">Recent lessons</h2>
          {recent.map((item) => <button className="tree-link" type="button" key={item.id}
            onClick={() => void navigate(item.id)}><Icon name="clock" size={15} /><span>{item.title}</span></button>)}
        </nav>}
      </aside>

      <main className="library-main">
        <nav aria-label="Breadcrumb" className="breadcrumbs">
          <button type="button" onClick={() => void navigate(null)}>Workspace</button>
          {trail.map((entry) => <span key={entry.id}><Icon name="chevron" size={13} />
            <button type="button" onClick={() => void navigate(null, entry.id)}>{entry.name}</button></span>)}
          {active && <span aria-current="page"><Icon name="chevron" size={13} /><span>{active.title}</span></span>}
        </nav>
        {problem && <p className="form-error" role="alert">{problem}</p>}
        {loadingLesson && <p role="status">Opening lesson…</p>}
        {active && opened ? <>
          <div className={`reader-header${activeKind === "tracker" ? " tracker-page-header" : ""}`}>
            <div><h1>{active.title}</h1>{active.description && <p>{active.description}</p>}</div>
            <div className="reader-actions">
              <Button variant="outline" onClick={() => void showAction(() => setEditor("edit"))}>Edit {activeKind}</Button>
              <details className="reader-menu">
                <summary aria-label={activeKind === "tracker" ? "Tracker actions" : "Lesson actions"}><Icon name="more" size={19} /></summary>
                <div>
                  {(["rename", "move", "delete"] as const).map((kind) => <button type="button" key={kind}
                    onClick={(event) => {
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      void showAction(() => setTask({ kind, lesson: active }));
                    }}>{kind[0].toUpperCase() + kind.slice(1)} {activeKind}</button>)}
                  <button type="button" onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    exportLesson(active.source, active.title);
                  }}>Export JSON</button>
                  <button type="button" onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    void showAction(() => setShowRevisions(true));
                  }}>Revision history</button>
                </div>
              </details>
            </div>
          </div>
          <div inert={loadingLesson}>
            <LessonReader key={`${active.id}-${active.version}`} lesson={active} progress={opened.progress} trackerProgress={opened.trackerProgress} quizAttempts={opened.quizAttempts} flushRef={flushRef} />
          </div>
        </> : !loadingLesson && <div className="folder-view stack">
          <h1>{activeFolder?.name ?? "Your lesson library"}</h1>
          {!(pages.get(folder)?.length || children.get(folder)?.length) && <p>
            {activeFolder ? "This folder is empty." : "Create a folder or save your first interactive lesson."}
          </p>}
          <div className="lesson-row">
            <Button onClick={() => setEditor("new")}><Icon name="plus" size={16} /> Create lesson</Button>
            <Button variant="outline" onClick={() => setTask({ kind: "create" })}>Create folder</Button>
          </div>
          <ul className="folder-cards">
            {children.get(folder)?.map((entry) => <li key={entry.id}><button type="button" onClick={() => {
              expandPath(folderPath(folders, entry.id));
              void navigate(null, entry.id);
            }}><Icon name="folder" /> <strong>{entry.name}</strong></button></li>)}
            {pages.get(folder)?.map((item) => <li key={item.id}><button type="button" onClick={() => void navigate(item.id)}>
              <Icon name={item.kind === "tracker" ? "check" : "file"} /> <span><strong>{item.title}</strong>{item.description && <small>{item.description}</small>}</span>
            </button></li>)}
          </ul>
        </div>}
        <p className="notice" role="status">{notice}</p>
      </main>
    </div>
    {task && <ManageItem task={task} folders={folders} parentId={folder} close={() => setTask(undefined)} saved={afterSave} />}
    {editor && <LessonEditor folders={folders} lesson={editor === "edit" ? active : undefined} trackerOnly={editor === "tracker" || editor === "edit" && activeKind === "tracker"} parentId={folder}
      close={() => setEditor(undefined)} saved={afterSave} />}
    {active && showRevisions && <Revisions lesson={active} close={() => setShowRevisions(false)} restored={afterSave} />}
    {showSettings && <Settings user={user} close={() => setShowSettings(false)} signOut={async () => {
      await flushRef.current?.();
      await request("logout");
      signOut();
    }} />}
  </div>;
}
