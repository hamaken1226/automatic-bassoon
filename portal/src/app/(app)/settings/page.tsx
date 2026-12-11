import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { SignOutButton } from "@/components/sign-out-button";
import { requireUser } from "@/lib/auth";
import { IeltsSettings } from "./ielts-settings";
import { VersantSettings } from "./versant-settings";
import { MoneySettings } from "./money-settings";

export const metadata: Metadata = { title: "設定" };

async function Account() {
  const user = await requireUser();
  return <p className="text-sm">{user.email}</p>;
}

export default function Page() {
  return (
    <>
      <PageHeader title="設定" />
      <section className="rounded-xl border border-border bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold text-muted">ログイン中のアカウント</h2>
        <Suspense fallback={<p className="text-sm text-muted">読み込み中…</p>}>
          <Account />
        </Suspense>
        <div className="mt-3 max-w-40 rounded-lg border border-border">
          <SignOutButton />
        </div>
      </section>
      <h2 className="mt-6 mb-2 text-sm font-semibold text-muted">お金</h2>
      <MoneySettings />
      <h2 id="versant" className="mt-6 mb-2 scroll-mt-4 text-sm font-semibold text-muted">Versant</h2>
      <VersantSettings />
      <h2 className="mt-6 mb-2 text-sm font-semibold text-muted">IELTS（以前の記録）</h2>
      <IeltsSettings />
    </>
  );
}
