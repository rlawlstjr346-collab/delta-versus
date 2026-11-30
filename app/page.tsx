import { WorkbenchClient } from "@/components/WorkbenchClient";
import { selectEcosystemPeers } from "@/lib/constellationPeers";

export default function HomePage() {
  const initialPeers = selectEcosystemPeers(null, null, 16);
  return <WorkbenchClient initialPeers={initialPeers} />;
}
