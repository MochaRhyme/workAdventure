import React, { useState, useCallback } from "react";
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    ScrollView,
    Alert,
    Image,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";

interface MyCustomBoss {
    id: number;
    name: string;
    max_hp: number;
    status: "PENDING" | "ACTIVE" | "REJECTED" | "CANCELED" | "DEFEATED";
    reject_reason: string | null;
}

export default function CustomBossScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";

    const [userId, setUserId] = useState<string | null>(null);
    const [userLevel, setUserLevel] = useState<number>(1);
    const [userGold, setUserGold] = useState<number>(0);

    const [name, setName] = useState("");
    const [maxHp, setMaxHp] = useState("2000");
    const [selectedImageUri, setSelectedImageUri] = useState<string | null>(
        null,
    );
    const [myBosses, setMyBosses] = useState<MyCustomBoss[]>([]);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    const loadData = useCallback(async () => {
        try {
            const id = await AsyncStorage.getItem("userId");
            if (!id) return;
            setUserId(id);

            const [userRes, bossRes] = await Promise.all([
                fetch(`${API_URL}/users/${id}`),
                fetch(`${API_URL}/users/${id}/custom-bosses`),
            ]);

            const userData = await userRes.json();
            if (userData && userData.length > 0) {
                setUserLevel(userData[0].level || 1);
                setUserGold(userData[0].gold || 0);
            }

            const bossData = await bossRes.json();
            if (Array.isArray(bossData)) {
                setMyBosses(bossData);
            }
        } catch (error) {
            console.error("커스텀 보스 데이터 로드 실패:", error);
        }
    }, [API_URL]);

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [loadData]),
    );

    // 스마트폰 갤러리에서 보스 이미지 선택 (1:1 정사각형 크롭 지원)
    const handlePickImage = async () => {
        if (isSubmitting) return;

        const permission =
            await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert(
                "권한 필요",
                "보스 이미지를 업로드하려면 갤러리 접근 권한이 필요합니다.",
            );
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.8,
        });

        if (!result.canceled && result.assets.length > 0) {
            setSelectedImageUri(result.assets[0].uri);
        }
    };

    // 선택한 이미지를 백엔드 서버(Cloudinary)로 업로드 후 URL 반환 (XMLHttpRequest 사용)
    const uploadBossImage = (uri: string): Promise<string> => {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            const filename = uri.split("/").pop() || "boss.jpg";
            const match = /\.(\w+)$/.exec(filename);
            const ext = match ? match[1].toLowerCase() : "jpeg";
            const mimeType = `image/${ext === "jpg" ? "jpeg" : ext}`;

            formData.append("image", {
                uri,
                name: filename,
                type: mimeType,
            } as any);

            const xhr = new XMLHttpRequest();
            xhr.open("POST", `${API_URL}/upload/boss-image`);

            xhr.onload = () => {
                try {
                    const data = JSON.parse(xhr.responseText);
                    if (
                        xhr.status >= 200 &&
                        xhr.status < 300 &&
                        data.imageUrl
                    ) {
                        resolve(data.imageUrl);
                    } else {
                        reject(
                            new Error(
                                data.message || "이미지 업로드에 실패했습니다.",
                            ),
                        );
                    }
                } catch {
                    reject(new Error("서버 응답을 처리할 수 없습니다."));
                }
            };

            xhr.onerror = () => {
                reject(
                    new Error("이미지 업로드 중 네트워크 오류가 발생했습니다."),
                );
            };

            xhr.send(formData);
        });
    };

    const handleSummon = async () => {
        if (!userId || isSubmitting) return;
        if (!name.trim()) {
            Alert.alert("입력 오류", "보스 이름을 입력해 주세요.");
            return;
        }

        // 이미지 업로드 전에 HP 범위 먼저 검증
        const parsedHp = parseInt(maxHp, 10);
        if (isNaN(parsedHp) || parsedHp < 500 || parsedHp > 100000) {
            Alert.alert(
                "입력 오류",
                "보스 체력은 500 ~ 100,000 사이의 숫자로 입력해 주세요.",
            );
            return;
        }

        Alert.alert(
            "커스텀 보스 소환 요청",
            `100,000 G를 소비하여 [${name.trim()}] 소환을 요청하시겠습니까?\n(관리자 검토 통과 전 취소하거나 반려 시 전액 환불됩니다.)`,
            [
                { text: "취소", style: "cancel" },
                {
                    text: "소환 요청",
                    onPress: async () => {
                        if (isSubmitting) return;
                        setIsSubmitting(true);
                        try {
                            let uploadedImageUrl = "";
                            if (selectedImageUri) {
                                uploadedImageUrl =
                                    await uploadBossImage(selectedImageUri);
                            }

                            const res = await fetch(
                                `${API_URL}/bosses/custom`,
                                {
                                    method: "POST",
                                    headers: {
                                        "Content-Type": "application/json",
                                    },
                                    body: JSON.stringify({
                                        userId: parseInt(userId, 10),
                                        name: name.trim(),
                                        max_hp: parsedHp,
                                        image_url: uploadedImageUrl,
                                    }),
                                },
                            );
                            const data = await res.json();
                            if (res.ok) {
                                Alert.alert("접수 완료", data.message);
                                setName("");
                                setMaxHp("2000");
                                setSelectedImageUri(null);
                                await loadData();
                            } else {
                                Alert.alert(
                                    "소환 불가",
                                    data.message || "소환 요청에 실패했습니다.",
                                );
                            }
                        } catch (error: any) {
                            console.error("소환 요청 오류:", error);
                            Alert.alert(
                                "오류",
                                error.message || "요청 중 오류가 발생했습니다.",
                            );
                        } finally {
                            setIsSubmitting(false);
                        }
                    },
                },
            ],
        );
    };

    const handleCancelBoss = (boss: MyCustomBoss) => {
        if (!userId || isSubmitting) return;
        Alert.alert(
            "소환 요청 취소",
            `[${boss.name}] 소환 요청을 취소하시겠습니까?\n소비한 100,000 G가 즉시 환불됩니다.`,
            [
                { text: "닫기", style: "cancel" },
                {
                    text: "요청 취소",
                    style: "destructive",
                    onPress: async () => {
                        if (isSubmitting) return;
                        setIsSubmitting(true);
                        try {
                            const res = await fetch(
                                `${API_URL}/bosses/custom/${boss.id}/cancel`,
                                {
                                    method: "PATCH",
                                    headers: {
                                        "Content-Type": "application/json",
                                    },
                                    body: JSON.stringify({
                                        userId: parseInt(userId, 10),
                                    }),
                                },
                            );
                            const data = await res.json();
                            if (res.ok) {
                                Alert.alert("취소 완료", data.message);
                                await loadData();
                            } else {
                                Alert.alert(
                                    "오류",
                                    data.message || "취소에 실패했습니다.",
                                );
                            }
                        } catch (error) {
                            console.error("소환 취소 오류:", error);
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

    const getStatusLabel = (status: MyCustomBoss["status"]) => {
        switch (status) {
            case "PENDING":
                return { text: "검토 대기 중", color: "#F57C00" };
            case "ACTIVE":
                return { text: "소환됨 (진행 중)", color: "#2E7D32" };
            case "REJECTED":
                return { text: "반려됨 (환불 완료)", color: "#D32F2F" };
            case "CANCELED":
                return { text: "취소됨 (환불 완료)", color: "#757575" };
            case "DEFEATED":
                return { text: "토벌 완료", color: "#1976D2" };
        }
    };

    const canSummon = userLevel >= 10 && userGold >= 100000;

    return (
        <ScrollView
            style={styles.scrollContainer}
            contentContainerStyle={styles.container}
        >
            <View style={styles.headerRow}>
                <TouchableOpacity
                    onPress={() => router.back()}
                    disabled={isSubmitting}
                >
                    <Text style={styles.backButton}>← 뒤로</Text>
                </TouchableOpacity>
                <Text style={styles.title}>커스텀 보스 소환</Text>
                <View style={{ width: 45 }} />
            </View>

            {/* 소환 조건 안내 박스 */}
            <View style={styles.conditionBox}>
                <Text style={styles.conditionTitle}>📌 소환 조건</Text>
                <Text
                    style={[
                        styles.conditionText,
                        userLevel >= 10 ? styles.okText : styles.failText,
                    ]}
                >
                    • 필요 레벨: Lv. 10 이상 (현재 Lv. {userLevel})
                </Text>
                <Text
                    style={[
                        styles.conditionText,
                        userGold >= 100000 ? styles.okText : styles.failText,
                    ]}
                >
                    • 필요 골드: 100,000 G (현재 {userGold.toLocaleString()} G)
                </Text>
                <Text style={styles.conditionSub}>
                    * 관리자 검토 승인 후 전체 유저에게 표시됩니다.
                </Text>
            </View>

            {/* 소환 입력 폼 */}
            <View style={styles.formBox}>
                <Text style={styles.label}>보스 이름</Text>
                <TextInput
                    style={styles.input}
                    placeholder="예: 야근의 마왕"
                    placeholderTextColor="#888"
                    value={name}
                    onChangeText={setName}
                    editable={!isSubmitting}
                />

                <Text style={styles.label}>보스 체력 (500 ~ 100,000)</Text>
                <TextInput
                    style={styles.input}
                    placeholder="2000"
                    placeholderTextColor="#888"
                    keyboardType="numeric"
                    value={maxHp}
                    onChangeText={setMaxHp}
                    editable={!isSubmitting}
                />

                <Text style={styles.label}>보스 이미지 (선택 사항)</Text>
                <TouchableOpacity
                    style={[
                        styles.imagePickerBox,
                        isSubmitting && { opacity: 0.6 },
                    ]}
                    onPress={handlePickImage}
                    disabled={isSubmitting}
                >
                    {selectedImageUri ? (
                        <Image
                            source={{ uri: selectedImageUri }}
                            style={styles.previewImage}
                        />
                    ) : (
                        <Text style={styles.imagePickerText}>
                            📷 갤러리에서 보스 이미지 선택하기
                        </Text>
                    )}
                </TouchableOpacity>
                {selectedImageUri && (
                    <TouchableOpacity
                        style={styles.removeImageBtn}
                        onPress={() => setSelectedImageUri(null)}
                        disabled={isSubmitting}
                    >
                        <Text style={styles.removeImageText}>
                            선택한 이미지 제거 (기본 이미지 사용)
                        </Text>
                    </TouchableOpacity>
                )}

                <TouchableOpacity
                    style={[
                        styles.summonButton,
                        (!canSummon || isSubmitting) &&
                            styles.summonButtonDisabled,
                    ]}
                    onPress={handleSummon}
                    disabled={!canSummon || isSubmitting}
                >
                    <Text style={styles.summonButtonText}>
                        {isSubmitting
                            ? "소환 요청 처리 중..."
                            : canSummon
                              ? "100,000 G로 소환 요청하기"
                              : "소환 조건을 충족하지 못했습니다"}
                    </Text>
                </TouchableOpacity>
            </View>

            {/* 내가 요청한 커스텀 보스 내역 */}
            <View style={styles.listBox}>
                <Text style={styles.sectionTitle}>📋 내 소환 요청 내역</Text>
                {myBosses.length === 0 ? (
                    <Text style={styles.emptyText}>
                        아직 요청한 커스텀 보스가 없습니다.
                    </Text>
                ) : (
                    myBosses.map((boss) => {
                        const statusInfo = getStatusLabel(boss.status);
                        return (
                            <View key={boss.id} style={styles.bossItem}>
                                <View style={styles.bossItemHeader}>
                                    <Text style={styles.bossItemName}>
                                        {boss.name} (HP:{" "}
                                        {boss.max_hp.toLocaleString()})
                                    </Text>
                                    <Text
                                        style={[
                                            styles.statusBadge,
                                            { color: statusInfo.color },
                                        ]}
                                    >
                                        {statusInfo.text}
                                    </Text>
                                </View>

                                {boss.status === "REJECTED" &&
                                    boss.reject_reason && (
                                        <Text style={styles.rejectReason}>
                                            반려 사유: {boss.reject_reason}
                                        </Text>
                                    )}

                                {boss.status === "PENDING" && (
                                    <TouchableOpacity
                                        style={[
                                            styles.cancelButton,
                                            isSubmitting && { opacity: 0.6 },
                                        ]}
                                        onPress={() => handleCancelBoss(boss)}
                                        disabled={isSubmitting}
                                    >
                                        <Text style={styles.cancelButtonText}>
                                            {isSubmitting
                                                ? "처리 중..."
                                                : "소환 취소 (100,000 G 환불)"}
                                        </Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        );
                    })
                )}
            </View>
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    scrollContainer: { flex: 1, backgroundColor: "#F5F5F5" },
    container: { paddingTop: 55, paddingBottom: 40, paddingHorizontal: 20 },
    headerRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 20,
    },
    backButton: { fontSize: 16, color: "#4CAF50", fontWeight: "bold" },
    title: { fontSize: 20, fontWeight: "bold", color: "#333" },
    conditionBox: {
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 16,
        marginBottom: 16,
        elevation: 2,
    },
    conditionTitle: { fontSize: 15, fontWeight: "bold", marginBottom: 8 },
    conditionText: { fontSize: 14, marginBottom: 4, fontWeight: "600" },
    okText: { color: "#2E7D32" },
    failText: { color: "#D32F2F" },
    conditionSub: { fontSize: 12, color: "#777", marginTop: 4 },
    formBox: {
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 16,
        marginBottom: 20,
        elevation: 2,
    },
    label: {
        fontSize: 14,
        fontWeight: "600",
        color: "#444",
        marginBottom: 6,
        marginTop: 8,
    },
    input: {
        borderWidth: 1,
        borderColor: "#DDD",
        borderRadius: 8,
        padding: 12,
        fontSize: 15,
        backgroundColor: "#FAFAFA",
    },
    imagePickerBox: {
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: "#BDBDBD",
        borderRadius: 10,
        height: 160,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: "#FAFAFA",
        overflow: "hidden",
    },
    imagePickerText: {
        fontSize: 14,
        color: "#666",
        fontWeight: "600",
    },
    previewImage: {
        width: "100%",
        height: "100%",
        resizeMode: "contain",
    },
    removeImageBtn: {
        alignItems: "center",
        marginTop: 8,
    },
    removeImageText: {
        fontSize: 12,
        color: "#D32F2F",
    },
    summonButton: {
        backgroundColor: "#7B1FA2",
        paddingVertical: 14,
        borderRadius: 10,
        alignItems: "center",
        marginTop: 18,
    },
    summonButtonDisabled: { backgroundColor: "#BDBDBD" },
    summonButtonText: { color: "#FFF", fontSize: 15, fontWeight: "bold" },
    listBox: {
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 16,
        elevation: 2,
    },
    sectionTitle: { fontSize: 16, fontWeight: "bold", marginBottom: 12 },
    emptyText: {
        color: "#999",
        textAlign: "center",
        paddingVertical: 16,
        fontSize: 14,
    },
    bossItem: {
        borderBottomWidth: 1,
        borderBottomColor: "#EEE",
        paddingVertical: 12,
    },
    bossItemHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },
    bossItemName: { fontSize: 15, fontWeight: "bold", color: "#333", flex: 1 },
    statusBadge: { fontSize: 12, fontWeight: "bold" },
    rejectReason: { fontSize: 13, color: "#D32F2F", marginTop: 6 },
    cancelButton: {
        marginTop: 10,
        backgroundColor: "#FFEBEE",
        borderWidth: 1,
        borderColor: "#EF9A9A",
        paddingVertical: 8,
        borderRadius: 8,
        alignItems: "center",
    },
    cancelButtonText: { color: "#C62828", fontSize: 13, fontWeight: "bold" },
});