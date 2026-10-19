import type { Metadata } from "next";
import { appConfig } from "./app";
export const appMetadata: Metadata = {
  title: appConfig.name,
  applicationName: appConfig.name,
  description: appConfig.description,
  robots: { index: false, follow: false },
  // Next's file-based favicon/icon/apple-icon assets contain the supplied PESO seal.
};
