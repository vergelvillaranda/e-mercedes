import { Bricolage_Grotesque } from "next/font/google";

import { OpeningAnimation } from "@/components/branding/opening-animation";
import { appMetadata } from "@/config/metadata";
import { Toaster } from "@/components/ui/sonner";

import "./globals.css";

const bricolageGrotesque = Bricolage_Grotesque({
  variable: "--font-bricolage-grotesque",
  subsets: ["latin"],
});

export const metadata = appMetadata;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${bricolageGrotesque.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <OpeningAnimation />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
