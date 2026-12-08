import { SidebarInset, SidebarProvider } from "@pitwall/ui/components/sidebar";
import { TooltipProvider } from "@pitwall/ui/components/tooltip";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "../index.css";
import { AppSidebar } from "@/components/app-sidebar";
import Providers from "@/components/providers";
import { SiteHeader } from "@/components/site-header";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({
	variable: "--font-geist-mono",
	subsets: ["latin"],
});

export const metadata: Metadata = {
	title: {
		default: "Pitwall — F1 car performance lab",
		template: "%s · Pitwall",
	},
	description:
		"Telemetry duels, car DNA, tyre degradation models, the development race and 3D race replays for Formula 1 fans.",
};

export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body
				className={`${geistSans.variable} ${geistMono.variable} antialiased`}
			>
				<Providers>
					<TooltipProvider>
						<SidebarProvider>
							<AppSidebar />
							<SidebarInset className="min-w-0">
								<SiteHeader />
								<div className="flex-1 p-4 md:p-6">{children}</div>
							</SidebarInset>
						</SidebarProvider>
					</TooltipProvider>
				</Providers>
			</body>
		</html>
	);
}
