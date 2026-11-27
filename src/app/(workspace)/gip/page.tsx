import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { requirePageAccess } from "@/lib/auth/server";

export const metadata = { title: "GIP | E-Peso Mercedes" };

export default async function Page() {
  await requirePageAccess("/gip");
  return (
    <>
      <PageHeader title="Government Internship Program" description="GIP records and program assistance." />
      <Card className="max-w-3xl overflow-hidden border-border/70 shadow-sm" aria-labelledby="gip-setup-heading">
        <CardHeader className="border-b border-border/60 bg-primary/5">
          <Badge variant="secondary" className="w-fit">Unavailable</Badge>
          <h2 id="gip-setup-heading" className="type-section-title">Setup pending</h2>
        </CardHeader>
        <CardContent className="space-y-3 pt-6 text-body text-muted-foreground">
          <p>The GIP registry is not available yet.</p>
          <p>Records, reports, exports and management tools will become available after setup and access approval.</p>
        </CardContent>
      </Card>
    </>
  );
}
