import type { ReactNode } from "react";

/** The top of every team page: its name, one line about it, and what you can do. */
export default function AdminHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return <header className="flex flex-wrap items-end justify-between gap-4"><div className="min-w-0"><h1 className="text-3xl font-black tracking-tight md:text-4xl">{title}</h1>{children && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{children}</p>}</div>{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</header>;
}
