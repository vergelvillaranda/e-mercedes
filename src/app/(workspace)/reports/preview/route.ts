import { requireActiveProfile } from "@/lib/auth/server";
import { handleReportRequest } from "@/features/reports/transport.server";
export async function POST(request:Request){return handleReportRequest(request,requireActiveProfile,"preview");}
