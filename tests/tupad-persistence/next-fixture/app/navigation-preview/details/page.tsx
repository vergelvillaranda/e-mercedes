import { cookies } from "next/headers";

export default async function Page() {
  // Bounded test delay verifies streaming feedback, not application throughput.
  if((await cookies()).get("navigation-test-delay")?.value==="bounded")await new Promise(resolve=>setTimeout(resolve,2000));
  return <section><h1>Synthetic navigation destination</h1><p>No records or credentials are present.</p></section>;
}
