import { appConfig } from "@/config/app";

export default function Home() {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 px-6 py-16">
      <section className="w-full max-w-lg rounded-xl border bg-card p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-muted-foreground">
          Public Employment Service Office
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          {appConfig.name}
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          {appConfig.description}
        </p>
      </section>
    </main>
  );
}
