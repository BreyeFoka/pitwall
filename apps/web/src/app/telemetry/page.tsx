import { Suspense } from "react";

import { TelemetryView } from "./view";

export const metadata = { title: "Telemetry duel" };

export default function Page() {
	return (
		<Suspense>
			<TelemetryView />
		</Suspense>
	);
}
