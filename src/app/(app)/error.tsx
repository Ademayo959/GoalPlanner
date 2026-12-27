"use client";

import { useEffect } from "react";
import { RotateCw } from "lucide-react";

// Shown instead of a blank screen when a page fails to load.
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const msg = error instanceof Error ? error.message : String(error);
  const needsMigration = /schema cache|does not exist|PGRST20\d|42703/.test(msg);

  return (
    <div className="card mt-6 py-8 text-center">
      <p className="mb-1 font-medium">Something went wrong</p>
      <p className="mx-auto mb-5 max-w-sm text-sm text-muted">
        {needsMigration
          ? "Your database is missing the latest update. Run supabase/migrations/002_horizons_reminders.sql in the Supabase SQL editor, then try again."
          : "This page couldn't load. Check your connection and try again. If it keeps happening, make sure the latest database update (supabase/migrations) has been run."}
      </p>
      <button className="btn-ghost" onClick={() => retry()}>
        <RotateCw size={15} /> Try again
      </button>
    </div>
  );
}
