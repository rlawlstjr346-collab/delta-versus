import type { Metadata } from "next";
import DeltaApp from "@/components/DeltaApp";

export const metadata: Metadata = { robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function EmbedPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return <DeltaApp embed initial={{ a: one(sp.q) || one(sp.a), b: one(sp.b), sa: one(sp.sa), sb: one(sp.sb) }} />;
}
