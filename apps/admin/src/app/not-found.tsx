import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <div className="text-4xl font-semibold text-slate-300">404</div>
      <p className="text-sm text-slate-600">This page does not exist.</p>
      <Link href="/" className="text-sm font-medium text-brand-600 hover:underline">
        Back to the dashboard
      </Link>
    </main>
  );
}
