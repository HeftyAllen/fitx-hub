/**
 * Every page imports its database functions from here. VITE_DATA_BACKEND decides what is behind them:
 * "postgres" uses src/lib/data, anything else uses Firestore as before. The types are Firestore's either way.
 */
import * as firebase from "firebase/firestore";
import * as postgres from "./api";

export const usingPostgres = import.meta.env.VITE_DATA_BACKEND === "postgres";
const chosen = (usingPostgres ? { ...firebase, ...postgres } : firebase) as typeof firebase;

export const {
  addDoc, collection, deleteDoc, deleteField, disableNetwork, doc, documentId, enableNetwork, FieldPath, getDoc, getDocs, limit,
  onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, where, writeBatch,
} = chosen;
export { Timestamp } from "firebase/firestore";
export type { DocumentData, Firestore } from "firebase/firestore";
