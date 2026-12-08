import { Suspense } from "react";

import { ReplayView } from "./view";

export const metadata = { title: "Race replay" };

export default function Page() {
	return (
		<Suspense>
			<ReplayView />
		</Suspense>
	);
}
