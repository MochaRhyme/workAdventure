import React, { useState, useCallback, useRef } from "react";
import {
    StyleSheet,
    Text,
    View,
    FlatList,
    TouchableOpacity,
    Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";

interface Todo {
    id: number;
    task_name: string;
    is_completed: number | boolean;
    repeat_type: string;
    target_date: string;
}

interface UserData {
    level: number;
    exp: number;
    streak: number;
    gold: number;
    role?: string;
}

interface NotificationItem {
    id: number;
    type: string;
    message: string;
}

export default function HomeScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";

    const [todos, setTodos] = useState<Todo[]>([]);
    const [userData, setUserData] = useState<UserData>({
        level: 1,
        exp: 0,
        streak: 0,
        gold: 0,
    });

    const isShowingAlertsRef = useRef(false);

    // 알림 유형별 팝업 제목 반환
    const getNotificationTitle = (type: string) => {
        switch (type) {
            case "BOSS_REWARD":
                return "🎉 보스 처치 보상";
            case "MONTHLY_REWARD":
                return "🏆 월간 랭킹 정산";
            case "CUSTOM_BOSS_APPROVED":
                return "✅ 커스텀 보스 승인";
            case "CUSTOM_BOSS_REJECTED":
                return "❌ 커스텀 보스 반려";
            default:
                return "🔔 알림";
        }
    };

    // 미확인 알림을 1건씩 순차적으로 Alert 출력
    const showNotificationsSequentially = useCallback(
        (list: NotificationItem[], index: number) => {
            if (index >= list.length) {
                isShowingAlertsRef.current = false;
                return;
            }

            const current = list[index];
            Alert.alert(
                getNotificationTitle(current.type),
                current.message,
                [
                    {
                        text: "확인",
                        onPress: () =>
                            showNotificationsSequentially(list, index + 1),
                    },
                ],
                { cancelable: false },
            );
        },
        [],
    );

    // 미확인 알림 조회 -> 읽음 처리 -> 순차 Alert 실행
    const checkUnreadNotifications = useCallback(
        async (userId: string) => {
            if (isShowingAlertsRef.current) return;

            try {
                const res = await fetch(
                    `${API_URL}/users/${userId}/notifications/unread`,
                );
                const notifications: NotificationItem[] = await res.json();

                if (Array.isArray(notifications) && notifications.length > 0) {
                    isShowingAlertsRef.current = true;
                    const ids = notifications.map((n) => n.id);

                    // 중복 노출 방지를 위해 조회된 알림을 즉시 읽음 처리
                    await fetch(
                        `${API_URL}/users/${userId}/notifications/read`,
                        {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ notificationIds: ids }),
                        },
                    );

                    showNotificationsSequentially(notifications, 0);
                }
            } catch (error) {
                console.error("미확인 알림 조회 실패:", error);
            }
        },
        [API_URL, showNotificationsSequentially],
    );

    const handleMenuPress = () => {
        const buttons: any[] = [];

        if (userData.role === "ADMIN") {
            buttons.push({
                text: "🛡️ 관리자: 커스텀 보스 검토",
                onPress: () => router.push("/admin-review" as any),
            });
        }

        buttons.push(
            {
                text: "로그아웃",
                style: "destructive",
                onPress: async () => {
                    await AsyncStorage.removeItem("userToken");
                    await AsyncStorage.removeItem("userId");
                    router.replace("/login");
                },
            },
            { text: "취소", style: "cancel" },
        );

        Alert.alert("메뉴", "원하시는 작업을 선택하세요.", buttons);
    };

    useFocusEffect(
        useCallback(() => {
            const loadHomeData = async () => {
                const id = await AsyncStorage.getItem("userId");
                if (!id) return;

                try {
                    const [todosRes, userRes] = await Promise.all([
                        fetch(`${API_URL}/users/${id}/todos`),
                        fetch(`${API_URL}/users/${id}`),
                    ]);

                    const todosData = await todosRes.json();
                    if (Array.isArray(todosData)) {
                        setTodos(todosData);
                    }

                    const userJson = await userRes.json();
                    if (userJson && userJson.length > 0) {
                        setUserData({
                            level: userJson[0].level || 1,
                            exp: userJson[0].exp || 0,
                            streak: userJson[0].streak || 0,
                            gold: userJson[0].gold || 0,
                            role: userJson[0].role || "USER",
                        });
                    }
                } catch (error) {
                    console.error("홈 데이터 불러오기 실패:", error);
                }

                // 로그인 직후 또는 홈 화면 진입 시 미확인 알림 확인 및 출력
                await checkUnreadNotifications(id);
            };

            loadHomeData();
        }, [API_URL, checkUnreadNotifications]),
    );

    const checkBossDefeat = (data: any) => {
        if (data.user) setUserData(data.user);
        if (data.bossDefeated) {
            Alert.alert(
                "🎉 보스 토벌 성공!",
                `[${data.defeatedBossName}] 보스가 처치되었습니다!\n당신의 보상 : 금화 ${data.earnedGold} G\n\n보스 레이드 탭에서 다음 보스를 선택해 주세요.`,
            );
        }
    };

    const toggleTodo = async (todoId: number) => {
        const targetTodo = todos.find((t) => t.id === todoId);
        if (!targetTodo) return;

        if (targetTodo.repeat_type === "NONE") {
            Alert.alert(
                "퀘스트 완수",
                "이 퀘스트를 정말 완료하셨나요?\n확인 시 목록에서 사라지고 보상이 지급됩니다.",
                [
                    { text: "취소", style: "cancel" },
                    {
                        text: "확인",
                        onPress: async () => {
                            setTodos((prev) =>
                                prev.filter((t) => t.id !== todoId),
                            );
                            try {
                                const response = await fetch(
                                    `${API_URL}/todos/${todoId}/toggle`,
                                    { method: "PATCH" },
                                );
                                if (response.ok) {
                                    const data = await response.json();
                                    checkBossDefeat(data);
                                }
                            } catch (error) {
                                console.error("서버 통신 오류:", error);
                            }
                        },
                    },
                ],
            );
            return;
        }

        if (targetTodo.repeat_type === "WEEKLY") {
            Alert.alert(
                "주간 퀘스트 완수",
                "이번 주 퀘스트를 완료하셨나요?\n확인 시 보상이 지급되며 7일 후 다시 체크할 수 있습니다.",
                [
                    { text: "취소", style: "cancel" },
                    {
                        text: "확인",
                        onPress: async () => {
                            const kstOffset = 9 * 60 * 60 * 1000;
                            const nextWeekDate = new Date(
                                Date.now() +
                                    kstOffset +
                                    7 * 24 * 60 * 60 * 1000,
                            )
                                .toISOString()
                                .split("T")[0];

                            setTodos((prev) =>
                                prev.map((t) =>
                                    t.id === todoId
                                        ? {
                                              ...t,
                                              is_completed: 0,
                                              target_date: nextWeekDate,
                                          }
                                        : t,
                                ),
                            );

                            try {
                                const response = await fetch(
                                    `${API_URL}/todos/${todoId}/toggle`,
                                    { method: "PATCH" },
                                );
                                if (response.ok) {
                                    const data = await response.json();
                                    checkBossDefeat(data);
                                }
                            } catch (error) {
                                console.error("서버 통신 오류:", error);
                            }
                        },
                    },
                ],
            );
            return;
        }

        setTodos((prev) =>
            prev.map((t) => {
                if (t.id === todoId) {
                    const isDone =
                        t.is_completed === 1 || t.is_completed === true;
                    return { ...t, is_completed: isDone ? 0 : 1 };
                }
                return t;
            }),
        );

        try {
            const response = await fetch(`${API_URL}/todos/${todoId}/toggle`, {
                method: "PATCH",
            });
            if (response.ok) {
                const data = await response.json();
                checkBossDefeat(data);
            }
        } catch (error) {
            console.error("서버 통신 오류:", error);
        }
    };

    const deleteTodo = async (todoId: number) => {
        Alert.alert("삭제 확인", "이 퀘스트를 포기하시겠습니까?", [
            { text: "취소", style: "cancel" },
            {
                text: "삭제",
                style: "destructive",
                onPress: async () => {
                    setTodos(todos.filter((todo) => todo.id !== todoId));
                    try {
                        await fetch(`${API_URL}/todos/${todoId}`, {
                            method: "DELETE",
                        });
                    } catch (error) {
                        console.error("삭제 오류:", error);
                    }
                },
            },
        ]);
    };

    const renderTodoItem = ({ item }: { item: Todo }) => {
        const isDone = item.is_completed === 1 || item.is_completed === true;
        const isRoutine = item.repeat_type && item.repeat_type !== "NONE";

        const kstOffset = 9 * 60 * 60 * 1000;
        const todayStr = new Date(Date.now() + kstOffset)
            .toISOString()
            .split("T")[0];

        const targetDateStr = item.target_date
            ? item.target_date.substring(0, 10)
            : todayStr;

        const tDate = new Date(`${targetDateStr}T00:00:00Z`);
        const cDate = new Date(`${todayStr}T00:00:00Z`);
        const diffDays = Math.round(
            (tDate.getTime() - cDate.getTime()) / (1000 * 60 * 60 * 24),
        );

        const isTargetDay = isRoutine ? diffDays <= 0 : diffDays === 0;

        return (
            <TouchableOpacity
                style={[
                    styles.todoItem,
                    !isTargetDay && styles.todoItemDisabled,
                ]}
                activeOpacity={0.7}
                onPress={() => (isTargetDay ? toggleTodo(item.id) : null)}
                onLongPress={() => deleteTodo(item.id)}
            >
                <View
                    style={{
                        flexDirection: "row",
                        alignItems: "center",
                        flex: 1,
                    }}
                >
                    <View
                        style={[
                            styles.checkbox,
                            isDone ? styles.checkboxCompleted : null,
                            !isTargetDay ? styles.checkboxDisabled : null,
                        ]}
                    />
                    <View>
                        <Text
                            style={[
                                styles.todoText,
                                isDone ? styles.todoTextCompleted : null,
                                !isTargetDay ? styles.todoTextDisabled : null,
                            ]}
                        >
                            {item.task_name}
                        </Text>
                        {!isTargetDay && (
                            <Text style={styles.upcomingDateText}>
                                {diffDays > 0
                                    ? `${diffDays}일 후 체크 가능 (${targetDateStr})`
                                    : `종료된 일정 (${targetDateStr})`}
                            </Text>
                        )}
                    </View>
                </View>
                <TouchableOpacity onPress={() => deleteTodo(item.id)}>
                    <Text style={styles.deleteButton}>❌</Text>
                </TouchableOpacity>
            </TouchableOpacity>
        );
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <View style={styles.userInfoContainer}>
                    <Text style={styles.levelText}>Lv. {userData.level}</Text>
                    <Text style={styles.streakText}>
                        🔥 {userData.streak}일
                    </Text>
                    <Text style={styles.goldText}>💰 {userData.gold} G</Text>
                </View>
                <TouchableOpacity onPress={handleMenuPress}>
                    <Text style={styles.menuButton}>☰</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.expContainer}>
                <View style={styles.expBarBackground}>
                    <View
                        style={[
                            styles.expBarFill,
                            { width: `${(userData.exp / 100) * 100}%` },
                        ]}
                    />
                </View>
                <Text style={styles.expText}>{userData.exp} / 100 EXP</Text>
            </View>

            <TouchableOpacity
                style={styles.newAddButton}
                onPress={() => router.push("/add-quest")}
            >
                <Text style={styles.newAddButtonText}>new +</Text>
            </TouchableOpacity>

            {todos.length === 0 ? (
                <Text style={styles.emptyText}>
                    로딩 중이거나 할 일이 없습니다.
                </Text>
            ) : (
                <FlatList
                    data={todos}
                    keyExtractor={(item) => item.id.toString()}
                    renderItem={renderTodoItem}
                    style={styles.list}
                />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#F5F5F5",
        paddingTop: 60,
        paddingHorizontal: 20,
    },
    header: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 10,
    },
    userInfoContainer: {
        flexDirection: "row",
        alignItems: "center",
    },
    levelText: {
        fontSize: 22,
        fontWeight: "bold",
        color: "#333",
        marginRight: 10,
    },
    streakText: {
        fontSize: 18,
        fontWeight: "bold",
        color: "#E25822",
    },
    goldText: {
        fontSize: 18,
        fontWeight: "bold",
        color: "#D4AF37",
        marginLeft: 12,
    },
    expContainer: {
        marginBottom: 20,
    },
    expBarBackground: {
        height: 12,
        backgroundColor: "#E0E0E0",
        borderRadius: 6,
        overflow: "hidden",
    },
    expBarFill: {
        height: "100%",
        backgroundColor: "#4CAF50",
    },
    expText: {
        fontSize: 12,
        color: "#666",
        textAlign: "right",
        marginTop: 4,
    },
    menuButton: {
        fontSize: 24,
        fontWeight: "bold",
        color: "#333",
    },
    newAddButton: {
        backgroundColor: "#FFF",
        borderWidth: 2,
        borderColor: "#4CAF50",
        padding: 15,
        borderRadius: 20,
        alignItems: "center",
        marginBottom: 20,
        width: "100%",
    },
    newAddButtonText: {
        color: "#4CAF50",
        fontSize: 18,
        fontWeight: "bold",
    },
    list: {
        width: "100%",
    },
    todoItem: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#FFF",
        padding: 15,
        borderRadius: 10,
        marginBottom: 10,
        shadowColor: "#000",
        shadowOpacity: 0.1,
        shadowRadius: 5,
        elevation: 3,
    },
    todoItemDisabled: {
        backgroundColor: "#EAEAEA",
        elevation: 0,
    },
    checkbox: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: "#4CAF50",
        marginRight: 15,
    },
    checkboxCompleted: {
        backgroundColor: "#4CAF50",
    },
    checkboxDisabled: {
        borderColor: "#AAA",
    },
    todoText: {
        fontSize: 16,
        color: "#333",
    },
    todoTextCompleted: {
        color: "#999",
        textDecorationLine: "line-through",
        textDecorationStyle: "solid",
    },
    todoTextDisabled: {
        color: "#999",
    },
    upcomingDateText: {
        fontSize: 12,
        color: "#4CAF50",
        marginTop: 4,
        fontWeight: "bold",
    },
    emptyText: {
        fontSize: 16,
        color: "#666",
        textAlign: "center",
        marginTop: 20,
    },
    deleteButton: {
        fontSize: 16,
        marginLeft: 10,
        padding: 5,
    },
});
