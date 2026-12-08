import { Suspense } from "react";

import { TyresView } from "./view";

export const metadata = { title: "Tyre lab" };

export default function Page() {
	return (
		<Suspense>
			<TyresView />
		</Suspense>
	);
}
