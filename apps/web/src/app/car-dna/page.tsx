import { Suspense } from "react";

import { CarDnaView } from "./view";

export const metadata = { title: "Car DNA" };

export default function Page() {
	return (
		<Suspense>
			<CarDnaView />
		</Suspense>
	);
}
