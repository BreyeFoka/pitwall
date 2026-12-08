import { Suspense } from "react";

import { StandingsView } from "./view";

export const metadata = { title: "Standings" };

export default function Page() {
	return (
		<Suspense>
			<StandingsView />
		</Suspense>
	);
}
