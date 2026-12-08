"use client";

import { Separator } from "@pitwall/ui/components/separator";
import { SidebarTrigger } from "@pitwall/ui/components/sidebar";

import { ModeToggle } from "./mode-toggle";

export function SiteHeader() {
	return (
		<header className="bg-background/80 sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b px-3 backdrop-blur">
			<SidebarTrigger />
			<Separator orientation="vertical" className="mx-1 h-4" />
			<span className="text-muted-foreground font-mono text-xs tracking-widest uppercase">
				Data: OpenF1 · Jolpica · FastF1
			</span>
			<div className="ml-auto flex items-center gap-1">
				<ModeToggle />
			</div>
		</header>
	);
}
