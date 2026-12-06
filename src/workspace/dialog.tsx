"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "../components/ui/button";

export function Dialog({ title, children, close, wide = false }: {
  title: string; children: ReactNode; close: () => void; wide?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} className={`workspace-dialog${wide ? " wide" : ""}`} aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="dialog-header">
      <h2 id={id}>{title}</h2><Button variant="ghost" onClick={close}>Close</Button>
    </div>
    <div className="dialog-body">{children}</div>
  </dialog>;
}
