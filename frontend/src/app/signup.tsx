import React, { useState } from "react";
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    Alert,
} from "react-native";
import { router } from "expo-router";

export default function SignupScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";

    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [passwordConfirm, setPasswordConfirm] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSignup = async () => {
        if (isSubmitting) return;

        if (!username.trim() || !password) {
            Alert.alert("알림", "아이디와 비밀번호를 모두 입력해주세요.");
            return;
        }
        if (password !== passwordConfirm) {
            Alert.alert("알림", "비밀번호가 일치하지 않습니다.");
            return;
        }

        setIsSubmitting(true);
        try {
            const response = await fetch(`${API_URL}/signup`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, password }),
            });

            const data = await response.json();

            if (response.ok) {
                Alert.alert("성공", "회원가입이 완료되었습니다!", [
                    { text: "확인", onPress: () => router.replace("/login") },
                ]);
            } else {
                Alert.alert(
                    "가입 실패",
                    data.message || "서버 오류가 발생했습니다.",
                );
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
            <Text style={styles.title}>새로운 모험가 등록</Text>

            <TextInput
                style={[styles.input, isSubmitting && styles.inputDisabled]}
                placeholder="사용할 유저 닉네임"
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
            <TextInput
                style={[styles.input, isSubmitting && styles.inputDisabled]}
                placeholder="비밀번호 확인"
                placeholderTextColor="#888"
                value={passwordConfirm}
                onChangeText={setPasswordConfirm}
                secureTextEntry
                editable={!isSubmitting}
            />

            <TouchableOpacity
                style={[styles.button, isSubmitting && styles.buttonDisabled]}
                onPress={handleSignup}
                disabled={isSubmitting}
            >
                <Text style={styles.buttonText}>
                    {isSubmitting ? "가입 처리 중..." : "가입하기"}
                </Text>
            </TouchableOpacity>

            <TouchableOpacity
                style={[styles.linkButton, isSubmitting && { opacity: 0.5 }]}
                onPress={() => router.back()}
                disabled={isSubmitting}
            >
                <Text style={styles.linkText}>
                    이미 계정이 있으신가요? 로그인하기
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
        marginBottom: 15,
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
        marginTop: 10,
    },
    buttonDisabled: {
        backgroundColor: "#A5D6A7",
    },
    buttonText: { color: "#fff", fontSize: 18, fontWeight: "bold" },
    linkButton: { marginTop: 20, alignItems: "center" },
    linkText: { color: "#4CAF50", fontSize: 16 },
});