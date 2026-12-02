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
import { Calendar } from "react-native-calendars";

export default function AddQuestScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";
    const [taskName, setTaskName] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [selectedDate, setSelectedDate] = useState(() => {
        const kstOffset = 9 * 60 * 60 * 1000;
        return new Date(Date.now() + kstOffset).toISOString().split("T")[0];
    });
    const [repeatType, setRepeatType] = useState("NONE");

    const handleAddQuest = async () => {
        if (isSubmitting) return;

        if (!taskName.trim()) {
            Alert.alert("알림", "퀘스트 내용을 입력해주세요.");
            return;
        }

        const kstOffset = 9 * 60 * 60 * 1000;
        const kstToday = new Date(Date.now() + kstOffset)
            .toISOString()
            .split("T")[0];
        const targetDate = selectedDate || kstToday;

        setIsSubmitting(true);
        try {
            const currentUserId = await AsyncStorage.getItem("userId");
            const response = await fetch(
                `${API_URL}/users/${currentUserId}/todos`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        task_name: taskName,
                        repeat_type: repeatType,
                        target_date: targetDate,
                    }),
                },
            );

            if (response.ok) {
                router.back();
            } else {
                Alert.alert("오류", "퀘스트 추가에 실패했습니다.");
            }
        } catch (error) {
            console.error(error);
            Alert.alert("통신 오류", "서버와 연결할 수 없습니다.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <View style={styles.container}>
            <TextInput
                style={styles.input}
                placeholder="일일 퀘스트 입력"
                placeholderTextColor="#888"
                value={taskName}
                onChangeText={setTaskName}
                editable={!isSubmitting}
            />

            <Calendar
                onDayPress={(day: any) => setSelectedDate(day.dateString)}
                markedDates={{
                    [selectedDate]: {
                        selected: true,
                        selectedColor: "#4CAF50",
                    },
                }}
            />

            <View style={styles.repeatContainer}>
                <Text style={styles.repeatTitle}>반복 설정</Text>
                {["NONE", "DAILY", "WEEKLY"].map((type) => (
                    <TouchableOpacity
                        key={type}
                        style={styles.radioOption}
                        onPress={() => setRepeatType(type)}
                        disabled={isSubmitting}
                    >
                        <View
                            style={[
                                styles.radioCircle,
                                repeatType === type && styles.radioSelected,
                            ]}
                        />
                        <Text>
                            {type === "NONE"
                                ? "반복 X"
                                : type === "DAILY"
                                  ? "매일"
                                  : "매주"}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            <View style={styles.buttonContainer}>
                <TouchableOpacity
                    style={[
                        styles.cancelButton,
                        isSubmitting && { opacity: 0.6 },
                    ]}
                    onPress={() => router.back()}
                    disabled={isSubmitting}
                >
                    <Text style={styles.cancelButtonText}>취소</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.addButton, isSubmitting && { opacity: 0.6 }]}
                    onPress={handleAddQuest}
                    disabled={isSubmitting}
                >
                    <Text style={styles.addButtonText}>
                        {isSubmitting ? "추가 중..." : "추가"}
                    </Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 20,
        backgroundColor: "#FFF",
        paddingTop: 60,
    },
    input: {
        borderWidth: 1,
        borderColor: "#DDD",
        padding: 15,
        borderRadius: 8,
        fontSize: 16,
        marginBottom: 20,
    },
    repeatContainer: {
        marginTop: 20,
        padding: 15,
        backgroundColor: "#F5F5F5",
        borderRadius: 8,
    },
    repeatTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 10 },
    radioOption: {
        flexDirection: "row",
        alignItems: "center",
        marginBottom: 10,
    },
    radioCircle: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: "#4CAF50",
        marginRight: 10,
    },
    radioSelected: { backgroundColor: "#4CAF50" },
    buttonContainer: {
        flexDirection: "row",
        justifyContent: "space-between",
        marginTop: "auto",
        gap: 10,
    },
    cancelButton: {
        flex: 1,
        backgroundColor: "#FFF",
        borderWidth: 2,
        borderColor: "#AAA",
        padding: 15,
        borderRadius: 8,
        alignItems: "center",
    },
    cancelButtonText: {
        color: "#AAA",
        fontSize: 18,
        fontWeight: "bold",
    },
    addButton: {
        flex: 1,
        backgroundColor: "#4CAF50",
        padding: 15,
        borderRadius: 8,
        alignItems: "center",
    },
    addButtonText: {
        color: "#FFF",
        fontSize: 18,
        fontWeight: "bold",
    },
});