import { requireActiveProfile } from "@/lib/auth/server";
import { getLmiDocumentResponse } from "@/features/dashboard/data.server";

// Route handlers do not inherit layout authorization. Check every request here.
export async function GET() { return getLmiDocumentResponse(requireActiveProfile); }
