import EmbedView from "@/components/EmbedView";
import { parseView } from "@/lib/derive";

export const metadata = { title: "DELTA. 임베드", robots: { index: false } };

export default async function EmbedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <EmbedView view={parseView(await searchParams)} />;
}
