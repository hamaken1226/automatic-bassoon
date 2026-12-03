import type { Metadata } from "next";
import { Suspense } from "react";
import { ShowApp } from "./show-app";

export const metadata: Metadata = { title: "公演の記録" };

export default function Page() {
  return (
    <Suspense>
      <ShowApp />
    </Suspense>
  );
}
