import type { Metadata } from "next";
import { Suspense } from "react";
import { ResultApp } from "./result-app";

export const metadata: Metadata = { title: "Versant の結果" };

export default function Page() {
  return (
    <Suspense>
      <ResultApp />
    </Suspense>
  );
}
