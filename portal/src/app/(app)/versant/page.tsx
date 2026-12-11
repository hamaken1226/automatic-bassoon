import type { Metadata } from "next";
import { VersantApp } from "./versant-app";

export const metadata: Metadata = { title: "Versant" };

export default function Page() {
  return <VersantApp />;
}
