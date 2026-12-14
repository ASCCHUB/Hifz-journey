import Link from "next/link";

// A missing address (an old link or a mistyped page) gets a calm page inside the app frame.
export default function NotFound() {
  return (
    <section className="app-fallback card mx-auto mt-6 flex max-w-md flex-col items-center gap-3 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-sm text-muted">This link may be old. Your Quran and your progress are still here.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link className="btn-primary" href="/">Go to home</Link>
        <Link className="btn" href="/mushaf">Open the Mushaf</Link>
      </div>
    </section>
  );
}
