import type { Person } from "@/lib/social";

export function Face({ person, size = 42 }: { person: Pick<Person, "name" | "photo">; size?: number }) {
  return <span aria-hidden="true" className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-primary/15 font-bold text-primary" style={{ width: size, height: size, fontSize: size * .4 }}>{person.photo ? <img src={person.photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : person.name[0]?.toUpperCase()}</span>;
}
