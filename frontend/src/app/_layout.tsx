import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import * as SplashScreen from "expo-splash-screen";
import { useColorScheme } from "react-native";
import { Stack, router } from "expo-router";
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { View, ActivityIndicator } from "react-native";

// 기존 애니메이션은 그대로 사용
import { AnimatedSplashOverlay } from "@/components/animated-icon";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
    const colorScheme = useColorScheme();
    const [isReady, setIsReady] = useState(false);

    useEffect(() => {
        const checkLoginStatus = async () => {
            try {
                const token = await AsyncStorage.getItem("userToken");
                if (token) {
                    // 자동 로그인이면 탭 메인 화면으로 이동
                    router.replace("/" as any);
                } else {
                    // 토큰이 없으면 로그인 화면으로 이동
                    router.replace("/login");
                }
            } catch (e) {
                router.replace("/login");
            } finally {
                setIsReady(true);
            }
        };

        checkLoginStatus();
    }, []);

    if (!isReady) {
        return (
            <View
                style={{
                    flex: 1,
                    justifyContent: "center",
                    alignItems: "center",
                }}
            >
                <ActivityIndicator size="large" color="#4CAF50" />
            </View>
        );
    }

    // 테마 프로바이더 안에 Stack 라우터를 감싸서 구성
    return (
        <ThemeProvider
            value={colorScheme === "dark" ? DarkTheme : DefaultTheme}
        >
            <AnimatedSplashOverlay />
            <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="login" />
				<Stack.Screen name="signup" /> {/* 이 줄을 새롭게 추가합니다 */}
                {/* 기존 앱 탭 그룹을 메인으로 인식시킴 */}
                <Stack.Screen name="(tabs)" />
            </Stack>
        </ThemeProvider>
    );
}
