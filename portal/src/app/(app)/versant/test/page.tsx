import type { Metadata } from "next";
import { Suspense } from "react";
import { TestRunner } from "./test-runner";

export const metadata: Metadata = { title: "Versant 模擬テスト" };

export default function Page() {
  return (
    <Suspense>
      <TestRunner />
    </Suspense>
  );
}
