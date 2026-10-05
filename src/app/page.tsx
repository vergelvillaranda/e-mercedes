import { appConfig } from "@/config/app";

export default function Home() {
  return (
    <main className="grid min-h-dvh place-items-center bg-muted/40 px-6 py-16">
      <section className="w-full max-w-lg rounded-xl border bg-card p-8 text-center shadow-sm">
        <p className="text-sm font-medium text-muted-foreground">
          Public Employment Service Office
        </p>
        <h1 className="type-page-title mt-2">
          {appConfig.name}
        </h1>
        <p className="type-helper mt-3">
          {appConfig.description}
        </p>
      </section>
    </main>
  );
}
