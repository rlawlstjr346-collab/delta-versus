import DeltaApp from "@/components/DeltaApp";

type SP = Promise<Record<string, string | string[] | undefined>>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return <DeltaApp embed={false} initial={{ a: one(sp.q) || one(sp.a), b: one(sp.b), sa: one(sp.sa), sb: one(sp.sb) }} />;
}
