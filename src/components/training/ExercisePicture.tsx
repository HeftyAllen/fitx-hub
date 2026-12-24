import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dumbbell } from "lucide-react";
import { searchExercises } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

export interface ExerciseInfo { gifUrl?: string; instructions?: string[]; secondaryMuscles?: string[]; target?: string; equipment?: string; bodyPart?: string }
const plain = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");
/** The exercise service changes its picture links every day, so a saved link is only good for a while. This gets today's, with the instructions. */
export function useExerciseInfo(name: string, wanted: boolean) {
  const { user } = useAuth(), key = plain(name);
  return useQuery<ExerciseInfo | null>({ queryKey: ["exercise-info", key], enabled: wanted && !!user && key.length > 2, staleTime: 3 * 3600_000, gcTime: 6 * 3600_000, retry: false, refetchOnWindowFocus: false,
    queryFn: async () => { const list = await searchExercises(key); return (Array.isArray(list) ? list : []).find(item => plain(item?.name ?? "") === key) ?? null; } });
}

/** Never a broken picture: an old link is swapped for a fresh one, and if there is none a quiet stand-in shows. */
export default function ExercisePicture({ name, url, className = "", decorative = false }: { name: string; url?: string; className?: string; decorative?: boolean }) {
  const [dead, setDead] = useState<string[]>([]), [ready, setReady] = useState("");
  useEffect(() => { setDead([]); setReady(""); }, [name, url]);
  const { data, isFetching } = useExerciseInfo(name, !!url && dead.includes(url));
  const source = [url, data?.gifUrl].find(link => link && !dead.includes(link)), loading = isFetching || (!!source && ready !== source);
  return <span className={`exercise-picture ${source ? "has-picture" : ""} ${loading ? "is-loading" : ""} ${className}`}>
    {source ? <img key={source} src={source} alt={decorative ? "" : `How to do ${name}`} loading="lazy" onLoad={() => setReady(source)} onError={() => setDead(list => [...list, source])} />
      : !isFetching && <Dumbbell aria-hidden="true" strokeWidth={1.4} />}
  </span>;
}
