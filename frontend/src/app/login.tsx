import React, { useState } from "react";
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";

export default function LoginScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";

    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleLogin = async () => {
        if (isSubmitting) return;

        if (!username.trim() || !password) {
            Alert.alert("알림", "아이디와 비밀번호를 모두 입력해주세요.");
            return;
        }

        setIsSubmitting(true);
        try {
            const response = await fetch(`${API_URL}/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, password }),
            });

            const data = await response.json();

            if (response.ok) {
                await AsyncStorage.setItem("userToken", data.token);
                await AsyncStorage.setItem("userId", data.userId.toString());
                router.replace("/" as any);
            } else {
                Alert.alert("로그인 실패", data.message);
            }
        } catch (error) {
            console.error(error);
            Alert.alert("오류", "서버와 연결할 수 없습니다.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <View style={styles.container}>
            <Text style={styles.title}>workAdventure 로그인</Text>
            <TextInput
                style={[styles.input, isSubmitting && styles.inputDisabled]}
                placeholder="유저 닉네임"
                placeholderTextColor="#888"
                value={username}
                onChangeText={setUsername}
                editable={!isSubmitting}
            />
            <TextInput
                style={[styles.input, isSubmitting && styles.inputDisabled]}
                placeholder="비밀번호"
                placeholderTextColor="#888"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                editable={!isSubmitting}
            />
            <TouchableOpacity
                style={[styles.button, isSubmitting && styles.buttonDisabled]}
                onPress={handleLogin}
                disabled={isSubmitting}
            >
                <Text style={styles.buttonText}>
                    {isSubmitting ? "로그인 중..." : "로그인"}
                </Text>
            </TouchableOpacity>
            <TouchableOpacity
                style={{
                    marginTop: 20,
                    alignItems: "center",
                    opacity: isSubmitting ? 0.5 : 1,
                }}
                onPress={() => router.push("/signup")}
                disabled={isSubmitting}
            >
                <Text style={{ color: "#4CAF50", fontSize: 16 }}>
                    처음이신가요? 회원가입하기
                </Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: "center",
        padding: 20,
        backgroundColor: "#fff",
    },
    title: {
        fontSize: 24,
        fontWeight: "bold",
        marginBottom: 30,
        textAlign: "center",
    },
    input: {
        borderWidth: 1,
        borderColor: "#ddd",
        padding: 15,
        borderRadius: 8,
        marginBottom: 20,
    },
    inputDisabled: {
        backgroundColor: "#F5F5F5",
        color: "#999",
    },
    button: {
        backgroundColor: "#4CAF50",
        padding: 15,
        borderRadius: 8,
        alignItems: "center",
    },
    buttonDisabled: {
        backgroundColor: "#A5D6A7",
    },
    buttonText: { color: "#fff", fontSize: 18, fontWeight: "bold" },
});
