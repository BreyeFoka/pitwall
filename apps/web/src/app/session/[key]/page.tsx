import { Suspense } from "react";

import { SessionView } from "./view";

export const metadata = { title: "Session" };

export default function Page() {
	return (
		<Suspense>
			<SessionView />
		</Suspense>
	);
}
