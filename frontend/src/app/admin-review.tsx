import React, { useState, useCallback } from "react";
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Image,
    Alert,
    Modal,
    TextInput,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";

interface PendingBoss {
    id: number;
    name: string;
    max_hp: number;
    image_url: string;
    creator_id: number;
    creator_name: string;
}

export default function AdminReviewScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";

    const [adminId, setAdminId] = useState<string | null>(null);
    const [pendingList, setPendingList] = useState<PendingBoss[]>([]);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    // 반려 사유 입력 모달 상태
    const [rejectModalVisible, setRejectModalVisible] = useState(false);
    const [selectedBoss, setSelectedBoss] = useState<PendingBoss | null>(null);
    const [rejectReason, setRejectReason] = useState("");

    const fetchPendingBosses = useCallback(async () => {
        try {
            const id = await AsyncStorage.getItem("userId");
            if (!id) return;
            setAdminId(id);

            const res = await fetch(
                `${API_URL}/admin/bosses/pending?adminId=${id}`,
            );
            const data = await res.json();
            if (res.ok && Array.isArray(data)) {
                setPendingList(data);
            } else {
                Alert.alert(
                    "접근 불가",
                    data.message || "관리자 권한이 없습니다.",
                );
                router.back();
            }
        } catch (error) {
            console.error("검토 대기 목록 로드 실패:", error);
        }
    }, [API_URL]);

    useFocusEffect(
        useCallback(() => {
            fetchPendingBosses();
        }, [fetchPendingBosses]),
    );

    const handleApprove = (boss: PendingBoss) => {
        if (!adminId || isSubmitting) return;
        Alert.alert(
            "보스 승인",
            `[${boss.name}] 보스 소환을 승인하시겠습니까?`,
            [
                { text: "취소", style: "cancel" },
                {
                    text: "승인",
                    onPress: async () => {
                        if (isSubmitting) return;
                        setIsSubmitting(true);
                        try {
                            const res = await fetch(
                                `${API_URL}/admin/bosses/${boss.id}/review`,
                                {
                                    method: "PATCH",
                                    headers: {
                                        "Content-Type": "application/json",
                                    },
                                    body: JSON.stringify({
                                        adminId: parseInt(adminId, 10),
                                        action: "APPROVE",
                                    }),
                                },
                            );
                            const data = await res.json();
                            if (res.ok) {
                                Alert.alert("승인 완료", data.message);
                                await fetchPendingBosses();
                            } else {
                                Alert.alert("오류", data.message);
                            }
                        } catch (error) {
                            console.error("승인 처리 오류:", error);
                            Alert.alert(
                                "통신 오류",
                                "서버와 연결할 수 없습니다.",
                            );
                        } finally {
                            setIsSubmitting(false);
                        }
                    },
                },
            ],
        );
    };

    const openRejectModal = (boss: PendingBoss) => {
        if (isSubmitting) return;
        setSelectedBoss(boss);
        setRejectReason("");
        setRejectModalVisible(true);
    };

    const submitReject = async () => {
        if (!adminId || !selectedBoss || isSubmitting) return;
        if (!rejectReason.trim()) {
            Alert.alert("입력 필요", "반려 사유를 입력해 주세요.");
            return;
        }

        setIsSubmitting(true);
        try {
            const res = await fetch(
                `${API_URL}/admin/bosses/${selectedBoss.id}/review`,
                {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        adminId: parseInt(adminId, 10),
                        action: "REJECT",
                        rejectReason: rejectReason.trim(),
                    }),
                },
            );
            const data = await res.json();
            if (res.ok) {
                setRejectModalVisible(false);
                Alert.alert("반려 완료", data.message);
                await fetchPendingBosses();
            } else {
                Alert.alert("오류", data.message);
            }
        } catch (error) {
            console.error("반려 처리 오류:", error);
            Alert.alert("통신 오류", "서버와 연결할 수 없습니다.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <View style={styles.wrapper}>
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.headerRow}>
                    <TouchableOpacity
                        onPress={() => router.back()}
                        disabled={isSubmitting}
                    >
                        <Text style={styles.backButton}>← 뒤로</Text>
                    </TouchableOpacity>
                    <Text style={styles.title}>🛡️ 커스텀 보스 검토</Text>
                    <View style={{ width: 45 }} />
                </View>

                {pendingList.length === 0 ? (
                    <View style={styles.emptyBox}>
                        <Text style={styles.emptyText}>
                            현재 검토 대기 중인 커스텀 보스가 없습니다.
                        </Text>
                    </View>
                ) : (
                    pendingList.map((boss) => (
                        <View key={boss.id} style={styles.card}>
                            <View style={styles.cardTop}>
                                <Image
                                    source={{ uri: boss.image_url }}
                                    style={styles.bossImage}
                                />
                                <View style={styles.bossInfo}>
                                    <Text style={styles.bossName}>
                                        {boss.name}
                                    </Text>
                                    <Text style={styles.bossMeta}>
                                        신청자: {boss.creator_name}
                                    </Text>
                                    <Text style={styles.bossMeta}>
                                        최대 체력:{" "}
                                        {boss.max_hp.toLocaleString()} HP
                                    </Text>
                                </View>
                            </View>

                            <View style={styles.btnRow}>
                                <TouchableOpacity
                                    style={[
                                        styles.btn,
                                        styles.approveBtn,
                                        isSubmitting && { opacity: 0.6 },
                                    ]}
                                    onPress={() => handleApprove(boss)}
                                    disabled={isSubmitting}
                                >
                                    <Text style={styles.btnText}>
                                        {isSubmitting ? "처리 중..." : "승인"}
                                    </Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[
                                        styles.btn,
                                        styles.rejectBtn,
                                        isSubmitting && { opacity: 0.6 },
                                    ]}
                                    onPress={() => openRejectModal(boss)}
                                    disabled={isSubmitting}
                                >
                                    <Text style={styles.btnText}>반려</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    ))
                )}
            </ScrollView>

            {/* 반려 사유 입력 모달 */}
            <Modal
                visible={rejectModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => {
                    if (!isSubmitting) setRejectModalVisible(false);
                }}
            >
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalBox}>
                        <Text style={styles.modalTitle}>
                            [{selectedBoss?.name}] 반려 사유 입력
                        </Text>
                        <TextInput
                            style={styles.modalInput}
                            placeholder="반려 사유를 입력하세요 (예: 부적절한 보스 이름)"
                            placeholderTextColor="#888"
                            value={rejectReason}
                            onChangeText={setRejectReason}
                            multiline
                            editable={!isSubmitting}
                        />
                        <View style={styles.modalBtnRow}>
                            <TouchableOpacity
                                style={[
                                    styles.modalBtn,
                                    styles.modalCancelBtn,
                                    isSubmitting && { opacity: 0.6 },
                                ]}
                                onPress={() => setRejectModalVisible(false)}
                                disabled={isSubmitting}
                            >
                                <Text style={styles.modalCancelText}>취소</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.modalBtn,
                                    styles.modalSubmitBtn,
                                    isSubmitting && { opacity: 0.6 },
                                ]}
                                onPress={submitReject}
                                disabled={isSubmitting}
                            >
                                <Text style={styles.modalSubmitText}>
                                    {isSubmitting
                                        ? "처리 중..."
                                        : "반려 확정"}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    wrapper: { flex: 1, backgroundColor: "#F5F5F5" },
    container: { paddingTop: 55, paddingBottom: 40, paddingHorizontal: 20 },
    headerRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 20,
    },
    backButton: { fontSize: 16, color: "#4CAF50", fontWeight: "bold" },
    title: { fontSize: 20, fontWeight: "bold", color: "#333" },
    emptyBox: {
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 30,
        alignItems: "center",
    },
    emptyText: { fontSize: 15, color: "#888" },
    card: {
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 16,
        marginBottom: 14,
        elevation: 2,
    },
    cardTop: { flexDirection: "row", alignItems: "center", marginBottom: 14 },
    bossImage: {
        width: 72,
        height: 72,
        borderRadius: 8,
        resizeMode: "contain",
        backgroundColor: "#FAFAFA",
        marginRight: 14,
    },
    bossInfo: { flex: 1 },
    bossName: {
        fontSize: 17,
        fontWeight: "bold",
        color: "#333",
        marginBottom: 4,
    },
    bossMeta: { fontSize: 13, color: "#666", marginBottom: 2 },
    btnRow: { flexDirection: "row", gap: 10 },
    btn: {
        flex: 1,
        paddingVertical: 11,
        borderRadius: 8,
        alignItems: "center",
    },
    approveBtn: { backgroundColor: "#4CAF50" },
    rejectBtn: { backgroundColor: "#E53935" },
    btnText: { color: "#FFF", fontSize: 14, fontWeight: "bold" },
    modalBackdrop: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.45)",
        justifyContent: "center",
        alignItems: "center",
        padding: 20,
    },
    modalBox: {
        width: "100%",
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 20,
    },
    modalTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 12 },
    modalInput: {
        borderWidth: 1,
        borderColor: "#DDD",
        borderRadius: 8,
        padding: 12,
        minHeight: 80,
        textAlignVertical: "top",
        marginBottom: 16,
    },
    modalBtnRow: { flexDirection: "row", gap: 10 },
    modalBtn: {
        flex: 1,
        paddingVertical: 12,
        borderRadius: 8,
        alignItems: "center",
    },
    modalCancelBtn: { backgroundColor: "#EEE" },
    modalSubmitBtn: { backgroundColor: "#E53935" },
    modalCancelText: { color: "#333", fontWeight: "bold" },
    modalSubmitText: { color: "#FFF", fontWeight: "bold" },
});