import React, { useState, useCallback, useRef } from "react";
import {
    View,
    Text,
    StyleSheet,
    Image,
    ScrollView,
    TouchableOpacity,
    Alert,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, router } from "expo-router";

interface Boss {
    id: number;
    name: string;
    max_hp: number;
    current_hp: number;
    image_url: string;
    creator_id?: number | null;
}

interface RankUser {
    id: number;
    username: string;
    level: number;
    streak: number;
    damage: number;
}

interface MonthlyRankUser {
    id: number;
    username: string;
    level: number;
    streak: number;
    monthly_damage: number;
}

export default function BossScreen() {
    const API_URL =
        process.env.EXPO_PUBLIC_API_URL ||
        "https://workadventure-zvmo.onrender.com";

    const [bossList, setBossList] = useState<Boss[]>([]);
    const [currentBossId, setCurrentBossId] = useState<number | null>(null);
    const [viewingBossId, setViewingBossId] = useState<number | null>(null);
    const [currentUserId, setCurrentUserId] = useState<string | null>(null);

    const [myContribution, setMyContribution] = useState<number>(0);
    const [myMonthlyDamage, setMyMonthlyDamage] = useState<number>(0);

    const [rankings, setRankings] = useState<RankUser[]>([]);
    const [monthlyRankings, setMonthlyRankings] = useState<MonthlyRankUser[]>(
        [],
    );
    const [rankingTab, setRankingTab] = useState<"BOSS" | "MONTHLY">("BOSS");
    const [isSelecting, setIsSelecting] = useState<boolean>(false);

    const viewingBossIdRef = useRef<number | null>(null);

    // 특정 보스의 랭킹 및 내 기여도 조회
    const fetchRankingForBoss = useCallback(
        async (bossId: number, userId: string | null) => {
            try {
                const rankRes = await fetch(
                    `${API_URL}/bosses/${bossId}/ranking`,
                );
                const rankData: RankUser[] = await rankRes.json();
                if (Array.isArray(rankData)) {
                    setRankings(rankData);
                    if (userId) {
                        const myRank = rankData.find(
                            (r) => r.id.toString() === userId.toString(),
                        );
                        setMyContribution(myRank ? myRank.damage : 0);
                    } else {
                        setMyContribution(0);
                    }
                }
            } catch (error) {
                console.error("보스 랭킹 불러오기 실패:", error);
            }
        },
        [API_URL],
    );

    // 보스 목록, 유저 정보, 월간 랭킹을 병렬(Promise.all)로 동시에 최신화
    const fetchBossData = useCallback(async () => {
        try {
            const activeUserId = await AsyncStorage.getItem("userId");
            setCurrentUserId(activeUserId);

            // 독립적인 3개 API를 동시에 병렬 호출하여 대기 시간 단축
            const [bossRes, userRes, monthlyRes] = await Promise.all([
                fetch(`${API_URL}/bosses`),
                activeUserId
                    ? fetch(`${API_URL}/users/${activeUserId}`)
                    : Promise.resolve(null),
                fetch(`${API_URL}/rankings/monthly`),
            ]);

            const [bossesData, userData, monthlyData] = await Promise.all([
                bossRes.json(),
                userRes ? userRes.json() : Promise.resolve(null),
                monthlyRes.json(),
            ]);

            const bosses: Boss[] = Array.isArray(bossesData) ? bossesData : [];
            setBossList(bosses);

            if (Array.isArray(monthlyData)) {
                setMonthlyRankings(monthlyData);
            }

            let selectedId: number | null = null;
            if (userData && userData.length > 0) {
                selectedId = userData[0].current_boss_id;
                setCurrentBossId(selectedId);
                setMyMonthlyDamage(userData[0].monthly_damage || 0);
            } else {
                setCurrentBossId(null);
                setMyMonthlyDamage(0);
            }

            // 화면에 표시할 보스 결정
            const prevViewingId = viewingBossIdRef.current;
            let nextViewingId: number | null = null;

            if (
                prevViewingId !== null &&
                bosses.some((b) => b.id === prevViewingId)
            ) {
                nextViewingId = prevViewingId;
            } else if (
                selectedId !== null &&
                bosses.some((b) => b.id === selectedId)
            ) {
                nextViewingId = selectedId;
            } else if (bosses.length > 0) {
                nextViewingId = bosses[0].id;
            }

            viewingBossIdRef.current = nextViewingId;
            setViewingBossId(nextViewingId);

            // 결정된 보스 ID를 기준으로 해당 보스 랭킹 조회 (nextViewingId에 의존하므로 순차 실행)
            if (nextViewingId !== null) {
                await fetchRankingForBoss(nextViewingId, activeUserId);
            } else {
                setRankings([]);
                setMyContribution(0);
            }
        } catch (error) {
            console.error("보스 데이터 불러오기 실패:", error);
        }
    }, [API_URL, fetchRankingForBoss]);

    useFocusEffect(
        useCallback(() => {
            fetchBossData();
        }, [fetchBossData]),
    );

    // 보스 카드 터치 시 해당 보스 미리보기 및 랭킹 즉시 조회
    const handleViewBoss = (bossId: number) => {
        viewingBossIdRef.current = bossId;
        setViewingBossId(bossId);
        fetchRankingForBoss(bossId, currentUserId);
    };

    const executeSelectBoss = async (bossId: number) => {
        if (!currentUserId || isSelecting) return;
        setIsSelecting(true);
        try {
            const response = await fetch(
                `${API_URL}/users/${currentUserId}/select-boss`,
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ bossId }),
                },
            );
            if (response.ok) {
                setCurrentBossId(bossId);
                viewingBossIdRef.current = bossId;
                setViewingBossId(bossId);
                await fetchBossData();
            } else {
                const err = await response.json();
                Alert.alert("오류", err.message || "보스 선택에 실패했습니다.");
            }
        } catch (error) {
            console.error("보스 선택 통신 오류:", error);
            Alert.alert("통신 오류", "서버와 연결할 수 없습니다.");
        } finally {
            setIsSelecting(false);
        }
    };

    const handleActionButtonPress = (targetBoss: Boss) => {
        if (currentBossId === targetBoss.id || isSelecting) return;

        if (currentBossId !== null) {
            Alert.alert(
                "보스 변경",
                "이미 선택한 보스가 있습니다. 기존 보스 처치 보상을 포기하시겠습니까?",
                [
                    { text: "취소", style: "cancel" },
                    {
                        text: "포기하고 변경",
                        style: "destructive",
                        onPress: () => executeSelectBoss(targetBoss.id),
                    },
                ],
            );
        } else {
            executeSelectBoss(targetBoss.id);
        }
    };

    const getRankBadge = (index: number) => {
        if (index === 0) return "🥇";
        if (index === 1) return "🥈";
        if (index === 2) return "🥉";
        return `${index + 1}위`;
    };

    const viewingBoss = bossList.find((b) => b.id === viewingBossId) || null;
    const isCurrentlyAttacking =
        viewingBoss !== null && viewingBoss.id === currentBossId;

    return (
        <ScrollView
            style={styles.scrollContainer}
            contentContainerStyle={styles.container}
            showsVerticalScrollIndicator={false}
        >
            <Text style={styles.title}>월드 보스 레이드</Text>

            {/* 보스 목록 가로 스크롤 */}
            <View style={styles.selectorWrapper}>
                <View style={styles.selectorHeader}>
                    <Text style={styles.sectionLabel}>🎯 보스 목록</Text>
                    <TouchableOpacity
                        style={styles.customSummonBtn}
                        onPress={() => router.push("/custom-boss" as any)}
                    >
                        <Text style={styles.customSummonBtnText}>
                            + 커스텀 보스 소환
                        </Text>
                    </TouchableOpacity>
                </View>
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.bossSelectorList}
                >
                    {bossList.map((b) => {
                        const isAttacking = b.id === currentBossId;
                        const isViewing = b.id === viewingBossId;

                        return (
                            <TouchableOpacity
                                key={b.id}
                                style={[
                                    styles.bossCard,
                                    isViewing && styles.bossCardViewing,
                                    isAttacking && styles.bossCardAttacking,
                                ]}
                                onPress={() => handleViewBoss(b.id)}
                            >
                                <Image
                                    source={{ uri: b.image_url }}
                                    style={styles.bossCardImage}
                                />
                                {b.creator_id ? (
                                    <Text style={styles.customBadge}>
                                        커스텀
                                    </Text>
                                ) : null}
                                <Text
                                    style={[
                                        styles.bossCardName,
                                        isAttacking &&
                                            styles.bossCardNameAttacking,
                                    ]}
                                    numberOfLines={1}
                                >
                                    {b.name}
                                </Text>
                                <Text style={styles.bossCardHp}>
                                    {b.current_hp} / {b.max_hp}
                                </Text>
                                {isAttacking && (
                                    <Text style={styles.attackingTag}>
                                        공략 중
                                    </Text>
                                )}
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            {/* 선택한 보스 상세 영역 */}
            {!viewingBoss ? (
                <View style={styles.emptyBox}>
                    <Text style={styles.emptyBoxTitle}>
                        표시할 보스가 없습니다
                    </Text>
                </View>
            ) : (
                <>
                    <Text style={styles.bossName}>{viewingBoss.name}</Text>

                    <Image
                        source={{ uri: viewingBoss.image_url }}
                        style={styles.bossImage}
                    />

                    {/* HP 게이지 */}
                    <View style={styles.hpContainer}>
                        <Text style={styles.hpText}>
                            HP: {viewingBoss.current_hp} / {viewingBoss.max_hp}
                        </Text>
                        <View style={styles.hpBarBackground}>
                            <View
                                style={[
                                    styles.hpBarFill,
                                    {
                                        width: `${Math.max(
                                            0,
                                            (viewingBoss.current_hp /
                                                viewingBoss.max_hp) *
                                                100,
                                        )}%`,
                                    },
                                ]}
                            />
                        </View>
                    </View>

                    {/* 공략하기 / 변경하기 / 공략 중 버튼 */}
                    {isCurrentlyAttacking ? (
                        <View style={styles.attackingStatusBadge}>
                            <Text style={styles.attackingStatusText}>
                                ⚔️ 현재 공략 중인 보스입니다
                            </Text>
                        </View>
                    ) : (
                        <TouchableOpacity
                            style={[
                                styles.actionButton,
                                currentBossId !== null
                                    ? styles.changeButton
                                    : styles.selectButton,
                                isSelecting && { opacity: 0.6 },
                            ]}
                            onPress={() => handleActionButtonPress(viewingBoss)}
                            disabled={isSelecting}
                        >
                            <Text style={styles.actionButtonText}>
                                {isSelecting
                                    ? "처리 중..."
                                    : currentBossId !== null
                                      ? "이 보스로 변경하기"
                                      : "이 보스 공략하기"}
                            </Text>
                        </TouchableOpacity>
                    )}

                    {/* 현재 공략 중인 보스일 때 내 보스 기여도 / 월간 누적 데미지 요약 */}
                    <View style={styles.contributionBox}>
                        {rankingTab === "BOSS" ? (
                            <>
                                <Text style={styles.contributionLabel}>
                                    ⚔️ [{viewingBoss.name}] 나의 기여 데미지
                                </Text>
                                <Text style={styles.contributionValue}>
                                    {myContribution.toLocaleString()} DMG
                                </Text>
                            </>
                        ) : (
                            <>
                                <Text style={styles.contributionLabel}>
                                    📅 이번 달 나의 누적 데미지
                                </Text>
                                <Text style={styles.contributionValue}>
                                    {myMonthlyDamage.toLocaleString()} DMG
                                </Text>
                            </>
                        )}
                    </View>

                    {/* 랭킹 탭 전환 버튼 (보스별 랭킹 / 월간 누적 랭킹) */}
                    <View style={styles.tabContainer}>
                        <TouchableOpacity
                            style={[
                                styles.tabButton,
                                rankingTab === "BOSS" && styles.tabButtonActive,
                            ]}
                            onPress={() => setRankingTab("BOSS")}
                        >
                            <Text
                                style={[
                                    styles.tabButtonText,
                                    rankingTab === "BOSS" &&
                                        styles.tabButtonTextActive,
                                ]}
                            >
                                보스별 랭킹
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[
                                styles.tabButton,
                                rankingTab === "MONTHLY" &&
                                    styles.tabButtonActive,
                            ]}
                            onPress={() => setRankingTab("MONTHLY")}
                        >
                            <Text
                                style={[
                                    styles.tabButtonText,
                                    rankingTab === "MONTHLY" &&
                                        styles.tabButtonTextActive,
                                ]}
                            >
                                월간 누적 랭킹
                            </Text>
                        </TouchableOpacity>
                    </View>

                    {/* 랭킹 보드 */}
                    <View style={styles.rankingContainer}>
                        {rankingTab === "BOSS" ? (
                            <>
                                <Text style={styles.rankingTitle}>
                                    🏆 [{viewingBoss.name}] 기여도 랭킹
                                </Text>
                                {rankings.length === 0 ? (
                                    <Text style={styles.emptyRankingText}>
                                        아직 참여 기록이 없습니다.
                                    </Text>
                                ) : (
                                    rankings.map((user, index) => {
                                        const isMe =
                                            currentUserId !== null &&
                                            user.id.toString() ===
                                                currentUserId.toString();

                                        return (
                                            <View
                                                key={user.id}
                                                style={[
                                                    styles.rankingRow,
                                                    isMe && styles.myRankingRow,
                                                ]}
                                            >
                                                <View style={styles.rankLeft}>
                                                    <Text
                                                        style={styles.rankBadge}
                                                    >
                                                        {getRankBadge(index)}
                                                    </Text>
                                                    <View>
                                                        <Text
                                                            style={[
                                                                styles.rankUsername,
                                                                isMe &&
                                                                    styles.myRankText,
                                                            ]}
                                                        >
                                                            {user.username}{" "}
                                                            {isMe ? "(나)" : ""}
                                                        </Text>
                                                        <Text
                                                            style={
                                                                styles.rankSubInfo
                                                            }
                                                        >
                                                            Lv.{user.level} · 🔥{" "}
                                                            {user.streak}일
                                                        </Text>
                                                    </View>
                                                </View>
                                                <Text
                                                    style={[
                                                        styles.rankDamage,
                                                        isMe &&
                                                            styles.myRankText,
                                                    ]}
                                                >
                                                    {user.damage.toLocaleString()}{" "}
                                                    DMG
                                                </Text>
                                            </View>
                                        );
                                    })
                                )}
                            </>
                        ) : (
                            <>
                                <Text style={styles.rankingTitle}>
                                    📅 월간 누적 데미지 랭킹
                                </Text>
                                {monthlyRankings.length === 0 ? (
                                    <Text style={styles.emptyRankingText}>
                                        이번 달 누적 데미지 기록이 없습니다.
                                    </Text>
                                ) : (
                                    monthlyRankings.map((user, index) => {
                                        const isMe =
                                            currentUserId !== null &&
                                            user.id.toString() ===
                                                currentUserId.toString();

                                        return (
                                            <View
                                                key={user.id}
                                                style={[
                                                    styles.rankingRow,
                                                    isMe && styles.myRankingRow,
                                                ]}
                                            >
                                                <View style={styles.rankLeft}>
                                                    <Text
                                                        style={styles.rankBadge}
                                                    >
                                                        {getRankBadge(index)}
                                                    </Text>
                                                    <View>
                                                        <Text
                                                            style={[
                                                                styles.rankUsername,
                                                                isMe &&
                                                                    styles.myRankText,
                                                            ]}
                                                        >
                                                            {user.username}{" "}
                                                            {isMe ? "(나)" : ""}
                                                        </Text>
                                                        <Text
                                                            style={
                                                                styles.rankSubInfo
                                                            }
                                                        >
                                                            Lv.{user.level} · 🔥{" "}
                                                            {user.streak}일
                                                        </Text>
                                                    </View>
                                                </View>
                                                <Text
                                                    style={[
                                                        styles.rankDamage,
                                                        isMe &&
                                                            styles.myRankText,
                                                    ]}
                                                >
                                                    {user.monthly_damage.toLocaleString()}{" "}
                                                    DMG
                                                </Text>
                                            </View>
                                        );
                                    })
                                )}
                            </>
                        )}
                    </View>
                </>
            )}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    scrollContainer: {
        flex: 1,
        backgroundColor: "#F5F5F5",
    },
    container: {
        alignItems: "center",
        paddingTop: 55,
        paddingBottom: 40,
    },
    title: {
        fontSize: 24,
        fontWeight: "bold",
        marginBottom: 15,
    },
    selectorWrapper: {
        width: "100%",
        marginBottom: 18,
    },
    sectionLabel: {
        fontSize: 15,
        fontWeight: "bold",
        color: "#444",
        marginLeft: 24,
    },
    bossSelectorList: {
        paddingHorizontal: 20,
        gap: 12,
    },
    bossCard: {
        width: 125,
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 10,
        alignItems: "center",
        borderWidth: 2,
        borderColor: "transparent",
        shadowColor: "#000",
        shadowOpacity: 0.06,
        shadowRadius: 4,
        elevation: 2,
    },
    bossCardViewing: {
        borderColor: "#E25822",
    },
    bossCardAttacking: {
        backgroundColor: "#F1F8E9",
        borderColor: "#4CAF50",
    },
    customBadge: {
        position: "absolute",
        top: 6,
        right: 6,
        zIndex: 10,
        elevation: 5,
        fontSize: 10,
        fontWeight: "bold",
        color: "#FFF",
        backgroundColor: "#7B1FA2",
        paddingHorizontal: 5,
        paddingVertical: 2,
        borderRadius: 6,
        overflow: "hidden",
    },
    bossCardImage: {
        width: 60,
        height: 60,
        resizeMode: "contain",
        marginBottom: 6,
    },
    bossCardName: {
        fontSize: 13,
        fontWeight: "bold",
        color: "#333",
        marginBottom: 2,
    },
    bossCardNameAttacking: {
        color: "#2E7D32",
    },
    bossCardHp: {
        fontSize: 11,
        color: "#777",
    },
    attackingTag: {
        marginTop: 5,
        fontSize: 11,
        fontWeight: "bold",
        color: "#2E7D32",
    },
    emptyBox: {
        width: "85%",
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 25,
        alignItems: "center",
        marginTop: 10,
    },
    emptyBoxTitle: {
        fontSize: 16,
        fontWeight: "bold",
        color: "#666",
    },
    bossName: {
        fontSize: 20,
        color: "#E25822",
        marginBottom: 12,
        fontWeight: "600",
    },
    bossImage: {
        width: 180,
        height: 180,
        resizeMode: "contain",
        marginBottom: 18,
    },
    hpContainer: {
        width: "85%",
        alignItems: "center",
        marginBottom: 18,
    },
    hpText: {
        fontSize: 16,
        fontWeight: "bold",
        marginBottom: 8,
    },
    hpBarBackground: {
        width: "100%",
        height: 20,
        backgroundColor: "#DDD",
        borderRadius: 10,
        overflow: "hidden",
    },
    hpBarFill: {
        height: "100%",
        backgroundColor: "#FF3B30",
    },
    actionButton: {
        width: "85%",
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: "center",
        marginBottom: 16,
        shadowColor: "#000",
        shadowOpacity: 0.1,
        shadowRadius: 4,
        elevation: 2,
    },
    selectButton: {
        backgroundColor: "#4CAF50",
    },
    changeButton: {
        backgroundColor: "#E25822",
    },
    actionButtonText: {
        color: "#FFF",
        fontSize: 16,
        fontWeight: "bold",
    },
    attackingStatusBadge: {
        width: "85%",
        backgroundColor: "#E8F5E9",
        borderWidth: 1,
        borderColor: "#4CAF50",
        paddingVertical: 12,
        borderRadius: 12,
        alignItems: "center",
        marginBottom: 16,
    },
    attackingStatusText: {
        color: "#2E7D32",
        fontSize: 15,
        fontWeight: "bold",
    },
    contributionBox: {
        width: "85%",
        backgroundColor: "#FFF",
        paddingVertical: 15,
        paddingHorizontal: 20,
        borderRadius: 12,
        alignItems: "center",
        marginBottom: 16,
        shadowColor: "#000",
        shadowOpacity: 0.08,
        shadowRadius: 5,
        elevation: 3,
    },
    contributionLabel: {
        fontSize: 14,
        color: "#666",
        fontWeight: "600",
        marginBottom: 4,
    },
    contributionValue: {
        fontSize: 22,
        fontWeight: "bold",
        color: "#333",
    },
    tabContainer: {
        flexDirection: "row",
        width: "85%",
        backgroundColor: "#E0E0E0",
        borderRadius: 10,
        padding: 4,
        marginBottom: 12,
    },
    tabButton: {
        flex: 1,
        paddingVertical: 10,
        alignItems: "center",
        borderRadius: 8,
    },
    tabButtonActive: {
        backgroundColor: "#FFF",
        shadowColor: "#000",
        shadowOpacity: 0.08,
        shadowRadius: 3,
        elevation: 2,
    },
    tabButtonText: {
        fontSize: 14,
        fontWeight: "600",
        color: "#666",
    },
    tabButtonTextActive: {
        color: "#2E7D32",
        fontWeight: "bold",
    },
    rankingContainer: {
        width: "85%",
        backgroundColor: "#FFF",
        borderRadius: 12,
        padding: 18,
        shadowColor: "#000",
        shadowOpacity: 0.08,
        shadowRadius: 5,
        elevation: 3,
    },
    rankingTitle: {
        fontSize: 16,
        fontWeight: "bold",
        color: "#333",
        marginBottom: 14,
    },
    emptyRankingText: {
        fontSize: 14,
        color: "#999",
        textAlign: "center",
        paddingVertical: 15,
    },
    rankingRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingVertical: 10,
        paddingHorizontal: 10,
        borderBottomWidth: 1,
        borderBottomColor: "#F0F0F0",
        borderRadius: 8,
    },
    myRankingRow: {
        backgroundColor: "#E8F5E9",
        borderBottomColor: "transparent",
    },
    rankLeft: {
        flexDirection: "row",
        alignItems: "center",
    },
    rankBadge: {
        fontSize: 16,
        fontWeight: "bold",
        width: 38,
        color: "#555",
    },
    rankUsername: {
        fontSize: 15,
        fontWeight: "600",
        color: "#333",
    },
    rankSubInfo: {
        fontSize: 12,
        color: "#888",
        marginTop: 2,
    },
    rankDamage: {
        fontSize: 15,
        fontWeight: "bold",
        color: "#E25822",
    },
    myRankText: {
        color: "#2E7D32",
        fontWeight: "bold",
    },
    selectorHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 24,
        marginBottom: 10,
    },
    customSummonBtn: {
        backgroundColor: "#7B1FA2",
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 14,
    },
    customSummonBtnText: {
        color: "#FFF",
        fontSize: 12,
        fontWeight: "bold",
    },
});