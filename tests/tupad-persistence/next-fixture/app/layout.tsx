declare const __E_PESO_PRESENTATION_FINGERPRINT__: string;
import { appMetadata } from "@/config/metadata";
import { Toaster } from "@/components/ui/sonner";
import "./dashboard-preview/fixture.css";
export const metadata = appMetadata;
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><head><meta name="isolated-source-fingerprint" content={__E_PESO_PRESENTATION_FINGERPRINT__}/></head><body>{children}<Toaster /></body></html>;
}
