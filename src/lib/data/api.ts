import { DataClient, type QuerySpec, type View, type ViewDoc } from "./client";
import { DataError, decode, encode, FieldPath, mergeFields, RemoveField, ServerNow, updateFields, type Wire, type WireMap, type Write } from "./values";

/** The parts of the Firestore SDK that Kilojoy uses, with the same names and behaviour. `db` is a DataClient. */
export class DocRef {
  readonly type = "document";
  constructor(readonly firestore: DataClient, readonly path: string) {}
  get id() { return this.path.slice(this.path.lastIndexOf("/") + 1); }
  get parent() { return new CollectionRef(this.firestore, this.path.slice(0, this.path.lastIndexOf("/"))); }
}
export class QueryRef {
  readonly type: string = "query";
  constructor(readonly firestore: DataClient, readonly spec: QuerySpec) {}
}
export class CollectionRef extends QueryRef {
  readonly type = "collection";
  constructor(firestore: DataClient, readonly path: string) { super(firestore, { parent: path, filters: [], ordering: [], limit: null, after: null }); }
  get id() { return this.path.slice(this.path.lastIndexOf("/") + 1); }
}
const join = (parts: string[], odd: boolean) => {
  const path = parts.join("/"), segments = path.split("/");
  if (parts.some(part => typeof part !== "string" || !part) || segments.some(part => !part) || (segments.length % 2 === 1) !== odd)
    throw new DataError("invalid-argument", `Invalid ${odd ? "collection" : "document"} reference: ${path}`);
  return path;
};
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const autoId = () => {
  let id = "";
  while (id.length < 20) for (const byte of crypto.getRandomValues(new Uint8Array(40))) if (byte < 248 && id.length < 20) id += ALPHABET[byte % 62];
  return id;
};
export function collection(from: DataClient | CollectionRef | DocRef, ...parts: string[]) {
  return from instanceof DataClient ? new CollectionRef(from, join(parts, true)) : new CollectionRef(from.firestore, join([from.path, ...parts], true));
}
export function doc(from: DataClient | CollectionRef | DocRef, ...parts: string[]) {
  if (from instanceof DataClient) return new DocRef(from, join(parts, false));
  return new DocRef(from.firestore, join([from.path, ...(parts.length ? parts : [autoId()])], false));
}

type Constraint = (spec: QuerySpec) => QuerySpec;
const fieldName = (field: string | FieldPath) => typeof field === "string" ? field : field.segments.join(".");
export const documentId = () => new FieldPath("__name__");
export const where = (field: string | FieldPath, op: string, value: unknown): Constraint => spec => {
  if (op !== "==") throw new DataError("unimplemented", `Filter "${op}" is not supported.`);
  return { ...spec, filters: [...spec.filters, [fieldName(field), "==", encode(value)]] };
};
export const orderBy = (field: string | FieldPath, direction: "asc" | "desc" = "asc"): Constraint => spec => ({ ...spec, ordering: [...spec.ordering, [fieldName(field), direction]] });
export const limit = (count: number): Constraint => spec => ({ ...spec, limit: count });
export const startAfter = (...values: unknown[]): Constraint => spec => ({ ...spec, after: values.map(value => encode(value)) });
export const query = (base: QueryRef, ...constraints: Constraint[]) => new QueryRef(base.firestore, constraints.reduce((spec, apply) => apply(spec), base.spec));

export class DocSnapshot {
  readonly metadata: { hasPendingWrites: boolean; fromCache: boolean };
  constructor(readonly ref: DocRef, private view: ViewDoc, fromCache: boolean) { this.metadata = { hasPendingWrites: view.pending, fromCache }; }
  get id() { return this.ref.id; }
  exists() { return this.view.data !== null; }
  data(options?: { serverTimestamps?: "estimate" | "previous" | "none" }) {
    return this.view.data === null ? undefined : decode(this.view.data, options?.serverTimestamps === "estimate", this.view.at) as Record<string, unknown>;
  }
  get(field: string | FieldPath) {
    return (typeof field === "string" ? field.split(".") : field.segments).reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], this.data());
  }
}
export class QuerySnapshot {
  readonly docs: DocSnapshot[]; readonly metadata: { hasPendingWrites: boolean; fromCache: boolean };
  constructor(readonly query: QueryRef, view: View) {
    this.docs = view.docs.map(item => new DocSnapshot(new DocRef(query.firestore, item.path), item, view.fromCache));
    this.metadata = { fromCache: view.fromCache, hasPendingWrites: view.docs.some(item => item.pending) };
  }
  get size() { return this.docs.length; }
  get empty() { return !this.docs.length; }
  forEach(callback: (doc: DocSnapshot) => void) { this.docs.forEach(doc => callback(doc)); }
}
const docSnapshot = (ref: DocRef, view: View) => new DocSnapshot(ref, view.docs[0], view.fromCache);

export const getDoc = async (ref: DocRef) => docSnapshot(ref, await ref.firestore.readDoc(ref.path));
export const getDocs = async (ref: QueryRef) => new QuerySnapshot(ref, await ref.firestore.readQuery(ref.spec));
export function onSnapshot(ref: DocRef | QueryRef, ...args: unknown[]): () => void {
  const options = typeof args[0] === "function" || (args[0] && typeof args[0] === "object" && "next" in args[0]) ? {} : args.shift() as { includeMetadataChanges?: boolean };
  const observer = typeof args[0] === "function" ? { next: args[0], error: args[1] } : args[0] as { next: unknown; error?: unknown };
  const next = observer.next as (snapshot: DocSnapshot | QuerySnapshot) => void;
  const error = observer.error as ((error: DataError) => void) | undefined;
  return ref.firestore.listen(ref instanceof DocRef ? { path: ref.path } : { spec: ref.spec }, {
    meta: !!options?.includeMetadataChanges,
    next: view => next(ref instanceof DocRef ? docSnapshot(ref, view) : new QuerySnapshot(ref, view)),
    error: failure => { if (error) error(failure); else console.error("[data] listener stopped:", failure.message); },
  });
}

type Data = Record<string, unknown>;
const setWrite = (ref: DocRef, data: Data, options?: { merge?: boolean }): Write => options?.merge
  ? { op: "merge", path: ref.path, fields: mergeFields(data) } : { op: "set", path: ref.path, data: encode(data) as WireMap };
const updateWrite = (ref: DocRef, first: unknown, second?: unknown, ...rest: unknown[]): Write => ({ op: "update", path: ref.path, fields: updateFields(first, second, rest) });

export const setDoc = (ref: DocRef, data: Data, options?: { merge?: boolean }) => ref.firestore.write([setWrite(ref, data, options)]);
export const updateDoc = (ref: DocRef, first: unknown, second?: unknown, ...rest: unknown[]) => ref.firestore.write([updateWrite(ref, first, second, ...rest)]);
export const deleteDoc = (ref: DocRef) => ref.firestore.write([{ op: "delete", path: ref.path }]);
export async function addDoc(parent: CollectionRef, data: Data) { const ref = doc(parent); await setDoc(ref, data); return ref; }

class Writes {
  protected list: Write[] = [];
  set(ref: DocRef, data: Data, options?: { merge?: boolean }) { this.push(setWrite(ref, data, options)); return this; }
  update(ref: DocRef, first: unknown, second?: unknown, ...rest: unknown[]) { this.push(updateWrite(ref, first, second, ...rest)); return this; }
  delete(ref: DocRef) { this.push({ op: "delete", path: ref.path }); return this; }
  protected push(write: Write) { this.list.push(write); }
}
class WriteBatch extends Writes {
  constructor(private client: DataClient) { super(); }
  commit() { const writes = this.list; this.list = []; return this.client.write(writes); }
}
class Transaction extends Writes {
  constructor(private tools: { get: (path: string) => Promise<View>; write: (write: Write) => void }) { super(); }
  async get(ref: DocRef) { return docSnapshot(ref, await this.tools.get(ref.path)); }
  protected push(write: Write) { this.tools.write(write); }
}
export const writeBatch = (db: DataClient) => new WriteBatch(db);
export const runTransaction = <T>(db: DataClient, work: (transaction: Transaction) => Promise<T>) => db.transact(tools => work(new Transaction(tools)));
export const serverTimestamp = () => new ServerNow();
export const deleteField = () => new RemoveField();
export const enableNetwork = async (db: DataClient) => db.setNetwork(true);
export const disableNetwork = async (db: DataClient) => db.setNetwork(false);
export { FieldPath };
export type { Wire };
