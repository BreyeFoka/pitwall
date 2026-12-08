import type { IconSvgElement } from "@hugeicons/react";
import { HugeiconsIcon } from "@hugeicons/react";

export function PageHeader({
	icon,
	eyebrow,
	title,
	description,
	children,
}: {
	icon?: IconSvgElement;
	eyebrow?: string;
	title: React.ReactNode;
	description?: React.ReactNode;
	children?: React.ReactNode;
}) {
	return (
		<div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
			<div className="flex items-start gap-3">
				{icon && (
					<div className="from-primary/25 to-primary/5 text-primary ring-primary/30 mt-1 flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br shadow-[0_8px_24px_-10px_var(--primary)] ring-1">
						<HugeiconsIcon icon={icon} strokeWidth={1.8} className="size-5" />
					</div>
				)}
				<div>
					{eyebrow && (
						<div className="text-primary font-mono text-[11px] tracking-[0.2em] uppercase">
							{eyebrow}
						</div>
					)}
					<h1 className="text-2xl font-bold tracking-tight md:text-3xl">
						{title}
					</h1>
					{description && (
						<p className="text-muted-foreground mt-1 max-w-2xl text-sm">
							{description}
						</p>
					)}
				</div>
			</div>
			{children && (
				<div className="flex flex-wrap items-center gap-2">{children}</div>
			)}
		</div>
	);
}
