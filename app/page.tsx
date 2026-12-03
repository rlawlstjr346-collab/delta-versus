import DeltaApp from "@/components/DeltaApp";
import { parseView } from "@/lib/derive";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const view = parseView(await searchParams);
  return <DeltaApp key={JSON.stringify([view.a, view.b])} initial={view} />;
}
