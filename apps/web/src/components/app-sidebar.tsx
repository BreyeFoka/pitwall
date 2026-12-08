"use client";

import {
	Analytics01Icon,
	Calendar03Icon,
	ChampionIcon,
	ChartIncreaseIcon,
	DashboardSquare01Icon,
	Dna01Icon,
	GarageIcon,
	PlayCircleIcon,
	TireIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
} from "@pitwall/ui/components/sidebar";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { EngineStatus } from "./f1/engine-status";

const groups = [
	{
		label: "Season",
		items: [
			{ href: "/", label: "Dashboard", icon: DashboardSquare01Icon },
			{ href: "/calendar", label: "Calendar", icon: Calendar03Icon },
			{ href: "/standings", label: "Standings", icon: ChampionIcon },
		],
	},
	{
		label: "Car performance",
		items: [
			{ href: "/telemetry", label: "Telemetry duel", icon: Analytics01Icon },
			{ href: "/car-dna", label: "Car DNA", icon: Dna01Icon },
			{
				href: "/development",
				label: "Development race",
				icon: ChartIncreaseIcon,
			},
			{ href: "/tyres", label: "Tyre lab", icon: TireIcon },
		],
	},
	{
		label: "Experience",
		items: [
			{ href: "/replay", label: "Race replay", icon: PlayCircleIcon },
			{ href: "/garage", label: "3D garage", icon: GarageIcon },
		],
	},
] as const;

export function AppSidebar() {
	const pathname = usePathname();
	return (
		<Sidebar collapsible="icon" variant="inset">
			<SidebarHeader>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton size="lg" render={<Link href="/" />}>
							<div className="from-primary text-primary-foreground glow-primary flex aspect-square size-8 items-center justify-center rounded-lg bg-linear-to-br to-[oklch(0.5_0.22_20)] font-mono text-sm font-black italic">
								PW
							</div>
							<div className="grid flex-1 text-left leading-tight">
								<span className="font-bold tracking-tight">PITWALL</span>
								<span className="text-muted-foreground text-xs">
									F1 car performance lab
								</span>
							</div>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>
			<SidebarContent>
				{groups.map((g) => (
					<SidebarGroup key={g.label}>
						<SidebarGroupLabel>{g.label}</SidebarGroupLabel>
						<SidebarGroupContent>
							<SidebarMenu>
								{g.items.map((item) => {
									const active =
										item.href === "/"
											? pathname === "/"
											: pathname.startsWith(item.href);
									return (
										<SidebarMenuItem key={item.href}>
											<SidebarMenuButton
												isActive={active}
												tooltip={item.label}
												render={<Link href={item.href} />}
											>
												<HugeiconsIcon icon={item.icon} strokeWidth={1.8} />
												<span>{item.label}</span>
											</SidebarMenuButton>
										</SidebarMenuItem>
									);
								})}
							</SidebarMenu>
						</SidebarGroupContent>
					</SidebarGroup>
				))}
			</SidebarContent>
			<SidebarFooter>
				<EngineStatus />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}
