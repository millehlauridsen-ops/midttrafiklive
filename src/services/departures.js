import { supabase } from "../lib/supabase.js";

export const DEPARTURE_REFRESH_MS = 30_000;

export async function getUpcomingDepartures(stopId, { signal } = {}) {
  const request = supabase.rpc("get_upcoming_departures", {
    p_stop_id: stopId,
  });
  const { data, error } = await (signal ? request.abortSignal(signal) : request);

  if (error) {
    throw error;
  }

  return data ?? [];
}
