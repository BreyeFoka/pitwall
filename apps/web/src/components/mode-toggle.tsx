"use client";

import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@pitwall/ui/components/button";
import { useTheme } from "next-themes";

export function ModeToggle() {
	const { resolvedTheme, setTheme } = useTheme();
	return (
		<Button
			variant="ghost"
			size="icon"
			aria-label="Toggle theme"
			onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
		>
			<HugeiconsIcon
				icon={Sun03Icon}
				className="size-4 scale-100 transition-all dark:scale-0"
			/>
			<HugeiconsIcon
				icon={Moon02Icon}
				className="absolute size-4 scale-0 transition-all dark:scale-100"
			/>
		</Button>
	);
}
