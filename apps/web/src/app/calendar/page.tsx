import { Suspense } from "react";

import { CalendarView } from "./view";

export const metadata = { title: "Calendar" };

export default function Page() {
	return (
		<Suspense>
			<CalendarView />
		</Suspense>
	);
}
