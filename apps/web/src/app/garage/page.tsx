import { Suspense } from "react";

import { GarageView } from "./view";

export const metadata = { title: "3D garage" };

export default function Page() {
	return (
		<Suspense>
			<GarageView />
		</Suspense>
	);
}
