import { Suspense } from "react";

import { DevelopmentView } from "./view";

export const metadata = { title: "Development race" };

export default function Page() {
	return (
		<Suspense>
			<DevelopmentView />
		</Suspense>
	);
}
