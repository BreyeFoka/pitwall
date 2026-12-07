import { Ionicons } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import {
	Button,
	Chip,
	Separator,
	Spinner,
	Surface,
	useThemeColor,
} from "heroui-native";
import { Text, View } from "react-native";

import { Container } from "@/components/container";
import { trpc } from "@/utils/trpc";

export default function Home() {
	const healthCheck = useQuery(trpc.healthCheck.queryOptions());
	const successColor = useThemeColor("success");
	const dangerColor = useThemeColor("danger");

	const isConnected = healthCheck?.data === "OK";
	const isLoading = healthCheck?.isLoading;

	return (
		<Container className="px-4 pb-4">
			<View className="mb-5 py-6">
				<Text className="text-foreground text-3xl font-semibold tracking-tight">
					Better T Stack
				</Text>
				<Text className="text-muted mt-1 text-sm">
					Full-stack TypeScript starter
				</Text>
			</View>

			<Surface variant="secondary" className="rounded-xl p-4">
				<View className="mb-3 flex-row items-center justify-between">
					<Text className="text-foreground font-medium">System Status</Text>
					<Chip
						variant="secondary"
						color={isConnected ? "success" : "danger"}
						size="sm"
					>
						<Chip.Label>{isConnected ? "LIVE" : "OFFLINE"}</Chip.Label>
					</Chip>
				</View>

				<Separator className="mb-3" />

				<Surface variant="tertiary" className="rounded-lg p-3">
					<View className="flex-row items-center">
						<View
							className={`mr-3 h-2 w-2 rounded-full ${isConnected ? "bg-success" : "bg-muted"}`}
						/>
						<View className="flex-1">
							<Text className="text-foreground text-sm font-medium">
								TRPC Backend
							</Text>
							<Text className="text-muted mt-0.5 text-xs">
								{isLoading
									? "Checking connection..."
									: isConnected
										? "Connected to API"
										: "API Disconnected"}
							</Text>
						</View>
						{isLoading && <Spinner size="sm" />}
						{!isLoading && isConnected && (
							<Ionicons
								name="checkmark-circle"
								size={18}
								color={successColor}
							/>
						)}
						{!isLoading && !isConnected && (
							<Ionicons name="close-circle" size={18} color={dangerColor} />
						)}
					</View>
				</Surface>
			</Surface>
		</Container>
	);
}
