import { searchProductionRecords } from "@/features/tupad/management/live-providers.server";
import { requireActiveProfile } from "@/lib/auth/server";
import { handleSearchRequest } from "@/features/search/transport.server";
export async function POST(request: Request) { return handleSearchRequest(request, requireActiveProfile, searchProductionRecords); }
