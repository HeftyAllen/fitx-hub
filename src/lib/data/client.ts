import { applyWrite, compare, DataError, denied, offline, type Wire, type WireMap, type Write } from "./values";

export interface QuerySpec { parent: string; filters: [string, "==", Wire][]; ordering: [string, "asc" | "desc"][]; limit: number | null; after: Wire[] | null }
export interface Transport {
  rpc<T>(name: "fitx_get" | "fitx_query" | "fitx_commit", args: Record<string, unknown>): Promise<T>;
  /** Calls `onChange` on every change, and `onJoined` each time the connection is (re)made. */
  subscribe(channel: string, onChange: () => void, onJoined: () => void): () => void;
}
export interface Batch { id: string; uid: string; at: number; writes: Write[] }
export interface Persistence {
  load(uid: string): Promise<{ docs: [string, CachedDoc][]; batches: Batch[] }>;
  saveDocs(uid: string, docs: [string, CachedDoc | null][]): Promise<void>;
  addBatch(batch: Batch): Promise<void>;
  removeBatch(id: string): Promise<void>;
  hasBatch(id: string): Promise<boolean>;
}
/** `data` is null when the record is known not to exist. */
export interface CachedDoc { data: WireMap | null; version: number }
export interface ViewDoc { path: string; id: string; data: WireMap | null; pending: boolean; at: number }
export interface View { docs: ViewDoc[]; fromCache: boolean }

interface Listener { next: (view: View) => void; error?: (error: DataError) => void; meta: boolean; last?: string }
interface Target {
  key: string; parent: string; path?: string; spec?: QuerySpec; listeners: Set<Listener>;
  /** Records the server listed last time, plus this device's saves it has not listed yet. */
  ids: Set<string>; acked: Set<string>; synced: boolean; failed: boolean; joined: boolean; running: boolean; again: boolean;
  channel?: string; stop?: () => void; timer?: ReturnType<typeof setTimeout>; expiry?: ReturnType<typeof setTimeout>;
}
interface Queued extends Batch { resolve?: () => void; reject?: (error: DataError) => void; stored: boolean }
interface GetResult { path: string; denied?: boolean; data: WireMap | null; version: number | null; channel: string }
interface CommitResult { repeat?: boolean; docs: { path: string; version: number | null; data?: WireMap | null; hidden?: boolean }[] }

const parentOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
const idOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const isNetwork = (error: unknown) => !(error instanceof DataError) || error.code === "unavailable";
const POLL_MS = 20_000;

/** Firestore's behaviour on top of PostgreSQL: a local copy, instant local saves, and a queue that survives a restart. */
export class DataClient {
  private uid: string | null = null;
  private cache = new Map<string, CachedDoc>();
  private pending: Queued[] = [];
  private targets = new Map<string, Target>();
  private epochs = new Map<string, number>();
  private network = true;
  private reachable = true;
  private flushing = false;
  private retry = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private session = 0;
  private started = false;
  private markReady!: () => void;
  private ready = new Promise<void>(resolve => { this.markReady = resolve; });
  private gets = new Map<string, { resolve: (result: GetResult) => void; reject: (error: unknown) => void }[]>();
  private dirty = new Map<string, CachedDoc | null>();
  private saveTimer?: ReturnType<typeof setTimeout>;

  constructor(private transport: Transport, private persistence?: Persistence, private onSaved?: (writes: Write[]) => void) {}

  // ------------------------------------------------------------ session
  /** Makes everything wait as soon as the account changes, until `setUser` says who is signed in. */
  hold() {
    if (!this.started) return;
    this.started = false;
    this.ready = new Promise<void>(resolve => { this.markReady = resolve; });
  }
  /** Each account has its own local copy and queue. Nothing is read or sent until we know who is signed in. */
  async setUser(uid: string | null) {
    if (this.started && uid === this.uid) return;
    const session = ++this.session;
    this.saveNow();
    this.hold();
    this.uid = uid; this.cache.clear(); this.pending = []; this.epochs.clear(); this.retry = 0;
    const stored = uid && this.persistence ? await this.persistence.load(uid).catch(() => null) : null;
    if (session !== this.session) return;
    for (const [path, entry] of stored?.docs ?? []) this.cache.set(path, entry);
    this.pending = [...(stored?.batches ?? []).map(batch => ({ ...batch, stored: true })), ...this.pending];
    this.started = true;
    this.markReady();
    for (const target of this.targets.values()) { target.synced = false; target.ids.clear(); target.acked.clear(); target.stop?.(); target.stop = undefined; target.channel = undefined; target.joined = false; this.emit(target); void this.refresh(target); }
    void this.flush();
  }
  setNetwork(enabled: boolean) {
    if (enabled === this.network) return;
    this.network = enabled;
    if (enabled) { this.retry = 0; this.resync(); void this.flush(); }
    else for (const target of this.targets.values()) { target.synced = false; this.emit(target); }
  }
  /** After reconnecting or reopening the app, check everything on screen again. */
  resync() { for (const target of this.targets.values()) void this.refresh(target); if (this.pending.length) void this.flush(); }
  get pendingCount() { return this.pending.length; }

  // ------------------------------------------------------------ local copy
  private view(path: string): ViewDoc & { known: boolean } {
    const cached = this.cache.get(path);
    let data = cached?.data ?? null, pending = false, at = 0, known = !!cached;
    for (const batch of this.pending) for (const write of batch.writes) if (write.path === path) {
      const next = applyWrite(data, write);
      if (next !== data || write.op === "delete") { pending = true; known = true; at = batch.at; }
      data = next;
    }
    return { path, id: idOf(path), data, pending, at, known };
  }
  private matches(spec: QuerySpec, doc: ViewDoc) {
    if (!doc.data) return false;
    const { data } = doc;
    return spec.filters.every(([field, , value]) => field in data && JSON.stringify(data[field]) === JSON.stringify(value))
      && spec.ordering.every(([field]) => field === "__name__" || field in data)
      && (!spec.after || this.order(spec, doc, spec.after) > 0);
  }
  private order(spec: QuerySpec, a: ViewDoc, b: ViewDoc | Wire[]) {
    const value = (doc: ViewDoc, field: string): Wire | undefined => field === "__name__" ? doc.id : doc.data?.[field];
    for (const [index, [field, direction]] of spec.ordering.entries()) {
      if (Array.isArray(b) && index >= b.length) break;
      const result = compare(value(a, field), Array.isArray(b) ? b[index] : value(b, field));
      if (result) return direction === "desc" ? -result : result;
    }
    if (Array.isArray(b)) return 0;
    const byId = a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    return spec.ordering.at(-1)?.[1] === "desc" ? -byId : byId;
  }
  private select(spec: QuerySpec, only?: Set<string>): ViewDoc[] {
    const paths = new Set(only);
    if (!only) for (const path of this.cache.keys()) if (parentOf(path) === spec.parent) paths.add(path);
    for (const batch of this.pending) for (const write of batch.writes) if (parentOf(write.path) === spec.parent) paths.add(write.path);
    const docs = [...paths].map(path => this.view(path)).filter(doc => this.matches(spec, doc)).sort((a, b) => this.order(spec, a, b));
    return spec.limit === null ? docs : docs.slice(0, spec.limit);
  }
  private store(path: string, data: WireMap | null, version: number | null) {
    const cached = this.cache.get(path);
    if (cached && version !== null && cached.version > version) return;
    const entry = { data, version: version ?? 0 };
    this.cache.set(path, entry); this.dirty.set(path, entry); this.saveSoon();
  }
  private forget(path: string) { if (this.cache.delete(path)) { this.dirty.set(path, null); this.saveSoon(); } }
  private saveSoon() { if (this.persistence && !this.saveTimer) this.saveTimer = setTimeout(() => this.saveNow(), 400); }
  saveNow() {
    clearTimeout(this.saveTimer); this.saveTimer = undefined;
    if (this.persistence && this.uid && this.dirty.size) void this.persistence.saveDocs(this.uid, [...this.dirty]).catch(() => {});
    this.dirty.clear();
  }

  // ------------------------------------------------------------ listening
  listen(what: { path: string } | { spec: QuerySpec }, listener: Listener): () => void {
    const key = "path" in what ? `d:${what.path}` : `q:${JSON.stringify(what.spec)}`;
    let target = this.targets.get(key);
    if (!target) {
      target = { key, listeners: new Set(), ids: new Set(), acked: new Set(), synced: false, failed: false, joined: false, running: false, again: false,
        ...("path" in what ? { path: what.path, parent: parentOf(what.path) } : { spec: what.spec, parent: what.spec.parent }) };
      this.targets.set(key, target);
    }
    // A view opened again has to be allowed again, so what is stored counts as unconfirmed until the server answers.
    if (target.expiry) { clearTimeout(target.expiry); target.expiry = undefined; target.synced = false; }
    target.listeners.add(listener);
    const own = target;
    void this.ready.then(() => { if (own.listeners.has(listener)) { this.emitTo(own, listener); if (!own.synced) void this.refresh(own); } });
    return () => {
      own.listeners.delete(listener);
      // Moving between pages often re-opens the same view, so keep it warm for a moment.
      if (!own.listeners.size && !own.expiry) own.expiry = setTimeout(() => this.close(own), 3000);
    };
  }
  private close(target: Target) {
    target.stop?.(); clearTimeout(target.timer); clearTimeout(target.expiry);
    if (this.targets.get(target.key) === target) this.targets.delete(target.key);
  }
  closeAll() { for (const target of [...this.targets.values()]) this.close(target); clearTimeout(this.retryTimer); this.saveNow(); }
  private fail(target: Target, error: DataError) {
    const listeners = [...target.listeners];
    target.listeners.clear(); this.close(target);
    for (const listener of listeners) listener.error?.(error);
  }
  private emit(target: Target) { for (const listener of [...target.listeners]) this.emitTo(target, listener); }
  private emitTo(target: Target, listener: Listener) {
    if (!this.started) return;
    let docs: ViewDoc[], cached: boolean;
    if (target.path) { const doc = this.view(target.path); docs = [doc]; cached = doc.known; }
    else { docs = this.select(target.spec!, target.synced ? new Set([...target.ids, ...target.acked]) : undefined); cached = docs.length > 0; }
    // Online with nothing stored: wait for the server rather than flash an empty screen.
    if (!target.synced && !cached && this.network && !target.failed) return;
    const fromCache = !target.synced;
    const signature = JSON.stringify([docs.map(doc => [doc.path, doc.data, doc.pending && doc.at, listener.meta && doc.pending]), listener.meta && fromCache]);
    if (signature === listener.last) return;
    listener.last = signature;
    listener.next({ docs, fromCache });
  }
  private touched(paths: Iterable<string>) {
    const changed = new Set(paths), parents = new Set([...changed].map(parentOf));
    for (const target of this.targets.values()) if (target.path ? changed.has(target.path) : parents.has(target.parent)) this.emit(target);
  }
  private soon(target: Target) { if (!target.timer) target.timer = setTimeout(() => { target.timer = undefined; void this.refresh(target); }, 40); }
  private async refresh(target: Target): Promise<void> {
    if (target.running) { target.again = true; return; }
    if (!this.network || this.targets.get(target.key) !== target) return;
    await this.ready;
    target.running = true; target.again = false;
    const session = this.session, epoch = this.epochs.get(target.parent) ?? 0;
    try {
      const channel = target.path ? await this.refreshDoc(target.path, target, epoch) : await this.refreshQuery(target, epoch);
      if (session !== this.session || this.targets.get(target.key) !== target) return;
      if (channel === null) target.again = true;
      else {
        target.synced = true; target.failed = false; this.reachable = true;
        if (channel !== target.channel) {
          target.stop?.(); target.channel = channel; target.joined = false;
          // Joining takes a moment, so look once more afterwards for anything that changed in between.
          target.stop = this.transport.subscribe(channel, () => this.soon(target), () => { target.joined = true; this.soon(target); });
          this.pollUntilJoined(target);
        }
        this.emit(target);
      }
    } catch (error) {
      if (session !== this.session || this.targets.get(target.key) !== target) return;
      if (!isNetwork(error)) { this.fail(target, error as DataError); return; }
      target.synced = false; target.failed = true; this.emit(target);
      this.retryLater();
    } finally {
      target.running = false;
    }
    if (target.again && this.targets.get(target.key) === target) this.soon(target);
  }
  private pollUntilJoined(target: Target) {
    setTimeout(() => {
      if (this.targets.get(target.key) !== target || target.joined || !target.channel) return;
      void this.refresh(target); this.pollUntilJoined(target);
    }, POLL_MS);
  }
  /** Returns null when one of our own saves landed meanwhile, which makes this answer out of date. */
  private async refreshDoc(path: string, target: Target, epoch: number) {
    const result = await this.get(path);
    if (result.denied) throw denied();
    if ((this.epochs.get(target.parent) ?? 0) !== epoch) return null;
    this.store(path, result.data, result.version);
    return result.channel;
  }
  private async refreshQuery(target: Target, epoch: number, full = false): Promise<string | null> {
    const spec = target.spec!;
    let since = 0;
    if (!full) for (const path of target.ids) since = Math.max(since, this.cache.get(path)?.version ?? 0);
    const result = await this.query(spec, since || null);
    if ((this.epochs.get(target.parent) ?? 0) !== epoch) return null;
    // The server skips records we already have. If any don't line up, ask for everything.
    for (const [id, version, data] of result.docs) if (data === undefined && this.cache.get(`${spec.parent}/${id}`)?.version !== version) return this.refreshQuery(target, epoch, true);
    const ids = new Set(result.docs.map(([id]) => `${spec.parent}/${id}`));
    if (spec.limit === null) for (const path of [...this.cache.keys()]) {
      const cached = this.cache.get(path);
      if (parentOf(path) === spec.parent && !ids.has(path) && cached?.data && this.matches(spec, { path, id: idOf(path), data: cached.data, pending: false, at: 0 })) this.forget(path);
    }
    for (const [id, version, data] of result.docs) if (data !== undefined) this.store(`${spec.parent}/${id}`, data, version);
    target.ids = ids; target.acked.clear();
    return result.channel;
  }

  // ------------------------------------------------------------ reading once
  private get(path: string) {
    return new Promise<GetResult>((resolve, reject) => {
      if (!this.gets.size) queueMicrotask(() => void this.sendGets());
      this.gets.set(path, [...(this.gets.get(path) ?? []), { resolve, reject }]);
    });
  }
  private async sendGets() {
    const waiting = [...this.gets]; this.gets = new Map();
    for (let start = 0; start < waiting.length; start += 100) {
      const group = waiting.slice(start, start + 100);
      try {
        const results = await this.transport.rpc<GetResult[]>("fitx_get", { paths: group.map(([path]) => path) });
        group.forEach(([, callers], index) => callers.forEach(caller => caller.resolve(results[index])));
      } catch (error) { group.forEach(([, callers]) => callers.forEach(caller => caller.reject(error))); }
    }
  }
  private query(spec: QuerySpec, since: number | null = null) {
    return this.transport.rpc<{ docs: [string, number, WireMap?][]; channel: string }>("fitx_query", {
      parent: spec.parent, filters: spec.filters, ordering: spec.ordering, max_rows: spec.limit, after_values: spec.after, since,
    });
  }
  async readDoc(path: string): Promise<View> {
    await this.ready;
    const epoch = this.epochs.get(parentOf(path)) ?? 0;
    if (this.network) try {
      const result = await this.get(path);
      if (result.denied) throw denied();
      // One of our own saves landed meanwhile, so this answer may be from before it. Ask again rather than guess, as lists do.
      if ((this.epochs.get(parentOf(path)) ?? 0) !== epoch) return this.readDoc(path);
      this.store(path, result.data, result.version);
      return { docs: [this.view(path)], fromCache: false };
    } catch (error) { if (!isNetwork(error)) throw error; }
    const doc = this.view(path);
    if (!doc.known) throw offline();
    return { docs: [doc], fromCache: true };
  }
  async readQuery(spec: QuerySpec): Promise<View> {
    await this.ready;
    const epoch = this.epochs.get(spec.parent) ?? 0;
    if (this.network) try {
      const result = await this.query(spec);
      if ((this.epochs.get(spec.parent) ?? 0) !== epoch) return this.readQuery(spec);
      for (const [id, version, data] of result.docs) this.store(`${spec.parent}/${id}`, data ?? null, version);
      return { docs: this.select(spec, new Set(result.docs.map(([id]) => `${spec.parent}/${id}`))), fromCache: false };
    } catch (error) { if (!isNetwork(error)) throw error; }
    return { docs: this.select(spec), fromCache: true };
  }

  // ------------------------------------------------------------ saving
  /** Shows the change at once. Resolves when the server has it, so while offline it stays pending, as Firestore does. */
  write(writes: Write[]): Promise<void> {
    if (!writes.length) return Promise.resolve();
    return new Promise<void>((resolve, reject) => {
      const queue = () => {
        if (!this.uid) { reject(denied()); return; }
        const batch: Queued = { id: crypto.randomUUID(), uid: this.uid, at: Date.now(), writes, resolve, reject, stored: false };
        this.pending.push(batch);
        this.touched(writes.map(write => write.path));
        void (async () => {
          if (this.persistence) try { await this.persistence.addBatch({ id: batch.id, uid: batch.uid, at: batch.at, writes }); batch.stored = true; } catch { /* still sent from memory */ }
          void this.flush();
        })();
      };
      if (this.started) queue(); else void this.ready.then(queue);
    });
  }
  private async flush(): Promise<void> {
    if (this.flushing || !this.network || !this.started || !this.pending.length) return;
    this.flushing = true;
    const session = this.session;
    try {
      while (this.pending.length && this.network && this.started && session === this.session) {
        const batch = this.pending[0];
        const done = await this.alone(async () => {
          // Another tab may have sent it already.
          if (batch.stored && !(await this.persistence!.hasBatch(batch.id).catch(() => true))) return { repeat: true, docs: [] } as CommitResult;
          const result = await this.transport.rpc<CommitResult>("fitx_commit", { commit_id: batch.id, writes: batch.writes });
          if (batch.stored) await this.persistence!.removeBatch(batch.id).catch(() => {});
          return result;
        }).then(result => ({ result }), (error: unknown) => ({ error }));
        if (session !== this.session) return;
        if ("error" in done) {
          if (isNetwork(done.error)) { this.retryLater(); return; }
          this.pending.shift();
          if (batch.stored) await this.persistence!.removeBatch(batch.id).catch(() => {});
          this.touched(batch.writes.map(write => write.path));
          batch.reject?.(done.error as DataError);
          continue;
        }
        this.retry = 0;
        this.pending.shift();
        this.absorb(done.result, batch.writes);
        batch.resolve?.();
      }
    } finally {
      this.flushing = false;
      if (session !== this.session) void this.flush();
    }
  }
  private alone<T>(work: () => Promise<T>): Promise<T> {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    return this.persistence && locks ? locks.request(`fitx-send-${this.uid}`, work) as Promise<T> : work();
  }
  private absorb(result: CommitResult, writes: Write[]) {
    this.onSaved?.(writes);
    const paths = new Set(writes.map(write => write.path));
    for (const path of paths) this.epochs.set(parentOf(path), (this.epochs.get(parentOf(path)) ?? 0) + 1);
    for (const doc of result.docs) if (doc.hidden) this.forget(doc.path); else { if (doc.data === null) this.cache.delete(doc.path); this.store(doc.path, doc.data ?? null, doc.version); }
    for (const target of this.targets.values()) for (const path of paths) if (!target.path && parentOf(path) === target.parent) target.acked.add(path);
    this.touched(paths);
    if (result.repeat) for (const target of this.targets.values()) if ([...paths].some(path => path === target.path || parentOf(path) === target.parent)) this.soon(target);
  }
  private retryLater() {
    if (this.retryTimer) return;
    this.retryTimer = setTimeout(() => { this.retryTimer = undefined; if (this.network) this.resync(); }, Math.min(30_000, 1000 * 2 ** this.retry++));
  }

  /** Reads, then saves only if nothing it read has changed since. Tries again when something has. */
  async transact<T>(work: (tools: { get: (path: string) => Promise<View>; write: (write: Write) => void }) => Promise<T>): Promise<T> {
    await this.ready;
    for (let attempt = 1; ; attempt++) {
      if (!this.network) throw offline();
      const seen = new Map<string, number>(), writes: Write[] = [];
      const value = await work({
        get: async path => {
          if (writes.length) throw new DataError("invalid-argument", "Firestore transactions require all reads to be executed before all writes.");
          let result: GetResult;
          try { result = await this.get(path); } catch (error) { throw isNetwork(error) ? offline() : error; }
          if (result.denied) throw denied();
          seen.set(path, result.version ?? 0);
          return { docs: [{ path, id: idOf(path), data: result.data, pending: false, at: 0 }], fromCache: false };
        },
        write: write => { writes.push(write); },
      });
      const checks = [...seen].map(([path, expect]) => ({ op: "check" as const, path, expect }));
      if (!writes.length) return value;
      try {
        const result = await this.transport.rpc<CommitResult>("fitx_commit", { commit_id: crypto.randomUUID(), writes: [...checks, ...writes] });
        this.absorb(result, writes);
        return value;
      } catch (error) {
        if (error instanceof DataError && error.code === "aborted" && attempt < 5) { await new Promise(resolve => setTimeout(resolve, 60 * attempt * Math.random())); continue; }
        throw isNetwork(error) ? offline() : error;
      }
    }
  }
}
