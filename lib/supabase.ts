// Compatibility bridge: all database, RPC, storage, and realtime calls run on Firebase RTDB.
export { firebaseDb as supabase } from "@/lib/firebaseDb";
