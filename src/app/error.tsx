"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-start justify-center gap-4 px-4 py-16">
      <h1 className="text-[26px] leading-[34px] font-semibold tracking-[-0.02em]">This page could not load</h1>
      <p className="text-sm text-muted-foreground">
        The app could not reach its database. If this keeps happening, check DATABASE_URL on the server.
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
