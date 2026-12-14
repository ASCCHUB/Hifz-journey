"use client";
import Link from "next/link";
import { useEffect } from "react";

// Shown in place of a page that crashed, inside the normal app frame, so the learner
// keeps the navigation and their saved progress (it lives on the device, not in the page).
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <section className="app-fallback card mx-auto mt-6 flex max-w-md flex-col items-center gap-3 text-center" role="alert">
      <h1 className="text-xl font-semibold">This page didn’t load</h1>
      <p className="text-sm text-muted">Your progress is safe on this device. Try the page again, or go back to your journey.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="btn-primary" onClick={reset}>Try again</button>
        <Link className="btn" href="/">Go to home</Link>
      </div>
    </section>
  );
}
