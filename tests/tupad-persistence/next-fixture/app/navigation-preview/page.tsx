import Link from "next/link";
import { NavigationPending } from "@/components/layout/navigation-pending";

export default function Page() {
  return <section className="space-y-4"><h1>Synthetic navigation source</h1><p>Mocked identity · network isolated · no database.</p>
    <Link href="/navigation-preview/details" className="relative inline-block rounded border px-4 py-2 pr-7">Open synthetic destination<NavigationPending/></Link>
    <Link href="/navigation-preview/blocked" prefetch={false} className="relative ml-3 inline-block rounded border px-4 py-2 pr-7">Open unprefetched destination<NavigationPending/></Link>
  </section>;
}
