import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { trainingStreak } from "@/lib/member-metrics";
import {
  collection, getDocs, setDoc, doc, Timestamp, getDoc,
} from "@/lib/data/firestore";

export interface ChallengeTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  type: "workouts" | "streak" | "volume" | "prs";
  target: number;
  targetLabel: string;
  xpReward: number;
  difficulty: "Easy" | "Medium" | "Hard" | "Extreme";
  color: string;
}

export interface JoinedChallenge {
  challengeId: string;
  joinedAt: Timestamp;
  completedAt?: Timestamp;
  xpAwarded?: boolean;
}

export interface ChallengeWithProgress extends ChallengeTemplate {
  joined: boolean;
  completed: boolean;
  progress: number;
  joinedAt?: Timestamp;
  completedAt?: Timestamp;
}

export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  {
    id: "first-workout",
    name: "First Steps",
    description: "Complete your very first workout",
    icon: "👟",
    type: "workouts",
    target: 1,
    targetLabel: "workout",
    xpReward: 50,
    difficulty: "Easy",
    color: "from-tone-mint to-tone-mint",
  },
  {
    id: "5-workouts",
    name: "Iron Week",
    description: "Complete 5 workouts total",
    icon: "🏋️",
    type: "workouts",
    target: 5,
    targetLabel: "workouts",
    xpReward: 100,
    difficulty: "Easy",
    color: "from-primary to-accent",
  },
  {
    id: "10-workouts",
    name: "Dedicated Athlete",
    description: "Complete 10 workouts",
    icon: "💪",
    type: "workouts",
    target: 10,
    targetLabel: "workouts",
    xpReward: 250,
    difficulty: "Medium",
    color: "from-tone-violet to-tone-violet",
  },
  {
    id: "30-workouts",
    name: "30 Workouts Club",
    description: "Complete 30 workouts",
    icon: "🏆",
    type: "workouts",
    target: 30,
    targetLabel: "workouts",
    xpReward: 750,
    difficulty: "Hard",
    color: "from-tone-amber to-tone-amber",
  },
  {
    id: "7day-streak",
    name: "7-Day Warrior",
    description: "Work out 7 days in a row",
    icon: "🔥",
    type: "streak",
    target: 7,
    targetLabel: "day streak",
    xpReward: 200,
    difficulty: "Medium",
    color: "from-destructive to-tone-amber",
  },
  {
    id: "30day-streak",
    name: "30-Day Legend",
    description: "Work out 30 days in a row",
    icon: "⚡",
    type: "streak",
    target: 30,
    targetLabel: "day streak",
    xpReward: 1000,
    difficulty: "Extreme",
    color: "from-tone-amber to-tone-amber",
  },
  {
    id: "first-pr",
    name: "PR Setter",
    description: "Set your first personal record",
    icon: "🎯",
    type: "prs",
    target: 1,
    targetLabel: "PR",
    xpReward: 100,
    difficulty: "Easy",
    color: "from-accent to-primary",
  },
  {
    id: "5-prs",
    name: "Record Breaker",
    description: "Set 5 personal records",
    icon: "💫",
    type: "prs",
    target: 5,
    targetLabel: "PRs",
    xpReward: 300,
    difficulty: "Medium",
    color: "from-tone-rose to-tone-rose",
  },
  {
    id: "volume-10k",
    name: "10K Club",
    description: "Lift 10,000 kg total volume",
    icon: "🏗️",
    type: "volume",
    target: 10000,
    targetLabel: "kg",
    xpReward: 200,
    difficulty: "Medium",
    color: "from-tone-mint to-accent",
  },
  {
    id: "volume-100k",
    name: "Volume King",
    description: "Lift 100,000 kg total volume",
    icon: "👑",
    type: "volume",
    target: 100000,
    targetLabel: "kg",
    xpReward: 1000,
    difficulty: "Extreme",
    color: "from-tone-amber to-tone-amber",
  },
];

export function useChallenges(enabled = true) {
  const { user } = useAuth();
  const [challenges, setChallenges] = useState<ChallengeWithProgress[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchChallenges = useCallback(async () => {
    if (!user || !enabled) { setChallenges([]); setLoading(false); return; }
    setLoading(true);
    try {
      const [joinedSnap, logsSnap, prsSnap] = await Promise.all([
        getDocs(collection(db, "users", user.uid, "joinedChallenges")),
        getDocs(collection(db, "users", user.uid, "workoutLogs")),
        getDocs(collection(db, "users", user.uid, "personalRecords")),
      ]);

      const joined: Record<string, JoinedChallenge> = {};
      joinedSnap.docs.forEach(d => { joined[d.id] = { challengeId: d.id, ...d.data() } as JoinedChallenge; });

      const workoutCount = logsSnap.docs.length;
      const totalVolume = logsSnap.docs.reduce((s, d) => s + ((d.data().totalVolume as number) || 0), 0);
      const prCount = prsSnap.docs.length;

      // The same streak as Today and the calendar: days with a finished workout.
      const streak = trainingStreak(logsSnap.docs.map(d => ({ id: d.id, date: d.data().date })));

      const getProgress = (type: ChallengeTemplate["type"]): number => {
        if (type === "workouts") return workoutCount;
        if (type === "streak") return streak;
        if (type === "volume") return totalVolume;
        if (type === "prs") return prCount;
        return 0;
      };

      const result: ChallengeWithProgress[] = CHALLENGE_TEMPLATES.map(tmpl => {
        const j = joined[tmpl.id];
        const progress = getProgress(tmpl.type);
        // Reaching the target is enough. Joining only pins a challenge to the member's list.
        const completed = j?.completedAt != null || progress >= tmpl.target;
        return {
          ...tmpl,
          joined: !!j,
          completed,
          progress,
          joinedAt: j?.joinedAt,
          completedAt: j?.completedAt,
        };
      });

      setChallenges(result);
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  }, [user, enabled]);

  useEffect(() => { fetchChallenges(); }, [fetchChallenges]);

  const joinChallenge = async (challengeId: string) => {
    if (!user) return;
    await setDoc(doc(db, "users", user.uid, "joinedChallenges", challengeId), {
      joinedAt: Timestamp.now(),
    });
    setChallenges(prev => prev.map(c =>
      c.id === challengeId ? { ...c, joined: true, joinedAt: Timestamp.now() } : c
    ));
  };

  const completeChallenge = async (challengeId: string) => {
    if (!user) return;
    const ref = doc(db, "users", user.uid, "joinedChallenges", challengeId);
    const existing = await getDoc(ref);
    if (existing.exists() && !existing.data().completedAt) {
      await setDoc(ref, { ...existing.data(), completedAt: Timestamp.now(), xpAwarded: true }, { merge: true });
    }
    setChallenges(prev => prev.map(c =>
      c.id === challengeId ? { ...c, completed: true, completedAt: Timestamp.now() } : c
    ));
  };

  return { challenges, loading, fetchChallenges, joinChallenge, completeChallenge };
}
