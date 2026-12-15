import express, { Request, Response } from "express";
import dotenv from "dotenv";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import cron from "node-cron";
import pool from "./db";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";

// ==========================================
// 1. 초기 설정 및 미들웨어
// ==========================================
dotenv.config();

// Cloudinary 환경 변수 연동
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

const app = express();
const port = parseInt(process.env.PORT || "3000", 10);
const JWT_SECRET = process.env.JWT_SECRET || "fallback_default_secret_key";

app.use(cors());
app.set("trust proxy", 1);
app.use(express.json());

// 디스크 대신 메모리(RAM)에 임시로 이미지를 받아 Cloudinary로 바로 전송 (최대 5MB)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith("image/")) {
            cb(null, true);
        } else {
            cb(new Error("이미지 파일만 업로드할 수 있습니다."));
        }
    },
});

// ==========================================
// 2. 공통 헬퍼 함수 (KST 날짜 계산)
// ==========================================
const getKstDates = () => {
    const kstOffset = 9 * 60 * 60 * 1000;
    const nowKst = new Date(Date.now() + kstOffset);
    const todayStr = nowKst.toISOString().split("T")[0]; // KST 기준 오늘 (YYYY-MM-DD)
    const yesterdayKst = new Date(nowKst.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayStr = yesterdayKst.toISOString().split("T")[0]; // KST 기준 어제 (YYYY-MM-DD)
    return { todayStr, yesterdayStr };
};

// ==========================================
// 3. 시스템 확인 및 개발/테스트용 API
// ==========================================

// 서버 상태 확인
app.get("/", (req: Request, res: Response) => {
    res.send(
        "workAdventure 백엔드 서버(TypeScript)가 정상적으로 실행 중입니다.",
    );
});

// DB 연결 테스트
app.get("/test-db", async (req: Request, res: Response) => {
    try {
        const connection = await pool.getConnection();
        console.log("MySQL 데이터베이스 연결 성공!");
        connection.release();
        res.send("MySQL 데이터베이스가 백엔드와 성공적으로 연결되었습니다.");
    } catch (error) {
        console.error("DB 연결 실패:", error);
        res.status(500).send(
            "데이터베이스 연결에 실패했습니다. 터미널의 에러 로그를 확인해주세요.",
        );
    }
});

// 테스트용 유저 임시 생성
app.get(
    "/create-test-user",
    async (req: Request, res: Response): Promise<any> => {
        try {
            const username = "테스트 유저";
            const rawPassword = "1234";
            const hashedPassword = await bcrypt.hash(rawPassword, 10);

            await pool.query(
                "INSERT INTO users (username, password) VALUES (?, ?)",
                [username, hashedPassword],
            );

            const [userRows]: any = await pool.query(
                "SELECT id FROM users WHERE username = ?",
                [username],
            );
            const newUserId = userRows[0].id;

            await pool.query(
                `INSERT INTO todos (user_id, task_name, is_completed) VALUES
                (?, '알고리즘 문제 1개 풀기', FALSE),
                (?, 'React Native 컴포넌트 복습', TRUE),
                (?, '물 2리터 마시기', FALSE)`,
                [newUserId, newUserId, newUserId],
            );

            res.send(
                "해싱된 테스트 유저와 할 일 데이터가 성공적으로 생성되었습니다!",
            );
        } catch (error) {
            console.error("테스트 유저 생성 실패:", error);
            res.status(500).send("데이터 생성 중 오류가 발생했습니다.");
        }
    },
);

// 자정 초기화 수동 테스트용 API (타임머신)
app.get("/simulate-midnight", async (req: Request, res: Response) => {
    const { todayStr } = getKstDates();
    try {
        // 1. 어제 달성하지 않은 유저 스트릭 0 리셋
        await pool.query(
            `UPDATE users SET streak = 0 WHERE last_streak_date IS NULL OR last_streak_date < ?`,
            [todayStr],
        );

        // 2. [테스트용 타임머신] 오늘 이미 달성한 사람의 기록을 하루 전(어제)으로 이동
        await pool.query(
            `UPDATE users SET last_streak_date = SUBDATE(last_streak_date, 1) WHERE last_streak_date = ?`,
            [todayStr],
        );

        // 3. 루틴 할 일 체크 해제 및 목표 날짜(target_date)를 최신 주기로 갱신
        await pool.query(
            `UPDATE todos 
             SET is_completed = 0,
                 target_date = CASE 
                     WHEN repeat_type = 'DAILY' AND target_date < ? THEN ?
                     WHEN repeat_type = 'WEEKLY' AND target_date < ? THEN DATE_ADD(target_date, INTERVAL 7 DAY)
                     ELSE target_date 
                 END
             WHERE IFNULL(repeat_type, 'NONE') != 'NONE'`,
            [todayStr, todayStr, todayStr],
        );

        res.send(
            "자정 초기화(및 타임머신) 로직이 수동으로 실행되었습니다! 스마트폰 앱을 새로고침 해보세요.",
        );
    } catch (error) {
        console.error("수동 초기화 에러:", error);
        res.status(500).send("초기화 에러");
    }
});

// 월간 랭킹 정산 수동 테스트용 API (브라우저에서 접속하여 테스트)
app.get("/simulate-monthly-reset", async (req: Request, res: Response) => {
    try {
        const result = await executeMonthlyReset();
        res.send(
            `월간 랭킹 정산이 수동으로 실행되었습니다! (정산 대상: ${result.participantCount}명, 총 데미지: ${result.totalMonthlyDamage})`,
        );
    } catch (error) {
        console.error("월간 랭킹 수동 정산 에러:", error);
        res.status(500).send("월간 랭킹 정산 에러");
    }
});

// ==========================================
// 4. 인증(Auth) API (로그인 / 회원가입)
// ==========================================

// 로그인
app.post("/login", async (req: Request, res: Response): Promise<any> => {
    const { username, password } = req.body;

    try {
        const [rows]: any = await pool.query(
            "SELECT * FROM users WHERE username = ?",
            [username],
        );

        if (rows.length === 0) {
            return res
                .status(401)
                .json({ message: "아이디 또는 비밀번호가 틀렸습니다." });
        }

        const user = rows[0];
        const isPasswordValid = await bcrypt.compare(password, user.password);

        if (!isPasswordValid) {
            return res
                .status(401)
                .json({ message: "아이디 또는 비밀번호가 틀렸습니다." });
        }

        const token = jwt.sign({ userId: user.id }, JWT_SECRET, {
            expiresIn: "7d",
        });
        res.json({ token, userId: user.id, username: user.username });
    } catch (error) {
        console.error("로그인 에러:", error);
        res.status(500).json({ message: "서버 오류" });
    }
});

// 회원가입
app.post("/signup", async (req: Request, res: Response): Promise<any> => {
    const { username, password } = req.body;

    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        await pool.query(
            "INSERT INTO users (username, password) VALUES (?, ?)",
            [username, hashedPassword],
        );
        res.status(201).json({ message: "회원가입 성공!" });
    } catch (error) {
        console.error("회원가입 에러:", error);
        res.status(500).json({ message: "서버 오류" });
    }
});

// ==========================================
// 5. 유저(Users) API
// ==========================================

// 전체 회원 목록 조회
app.get("/users", async (req: Request, res: Response) => {
    try {
        const [rows] = await pool.query("SELECT * FROM users");
        res.json(rows);
    } catch (error) {
        console.error("회원 조회 실패:", error);
        res.status(500).send("서버 오류가 발생했습니다.");
    }
});

// 특정 유저의 게임화 데이터(레벨, 경험치, 스트릭, 골드, 기여도) 조회
app.get("/users/:userId", async (req: Request, res: Response): Promise<any> => {
    const userId = req.params.userId;

    try {
        const [rows]: any = await pool.query(
            `SELECT id, username, role, level, exp, streak, 
                    IFNULL(gold, 0) as gold, 
                    current_boss_id, 
                    IFNULL(monthly_damage, 0) as monthly_damage 
             FROM users WHERE id = ?`,
            [userId],
        );

        if (rows.length === 0) {
            return res
                .status(404)
                .json({ message: "유저를 찾을 수 없습니다." });
        }

        res.json(rows);
    } catch (error) {
        console.error("유저 정보 조회 실패:", error);
        res.status(500).json({ message: "서버 오류가 발생했습니다." });
    }
});

// ==========================================
// 6. 할 일(Todos) API
// ==========================================

// 특정 유저의 할 일 목록 조회 (KST 포맷팅 및 정렬 적용)
app.get(
    "/users/:userId/todos",
    async (req: Request, res: Response): Promise<any> => {
        const userId = req.params.userId;

        try {
            const [rows] = await pool.query(
                `SELECT id, user_id, task_name, is_completed, repeat_type, DATE_FORMAT(target_date, '%Y-%m-%d') AS target_date
                 FROM todos 
                 WHERE user_id = ? AND (IFNULL(repeat_type, 'NONE') != 'NONE' OR is_completed = 0)
                 ORDER BY CASE WHEN repeat_type = 'NONE' THEN 0 ELSE 1 END, target_date ASC`,
                [userId],
            );
            res.json(rows);
        } catch (error) {
            console.error("할 일 목록 조회 실패:", error);
            res.status(500).send("데이터베이스 오류가 발생했습니다.");
        }
    },
);

// 새로운 할 일 추가 (KST 오늘 날짜 기본값 적용)
app.post(
    "/users/:userId/todos",
    async (req: Request, res: Response): Promise<any> => {
        const userId = req.params.userId as string;
        const { task_name, repeat_type, target_date } = req.body;

        if (!task_name) {
            return res
                .status(400)
                .json({ message: "할 일 내용(task_name)이 필요합니다." });
        }

        const { todayStr } = getKstDates();
        const finalRepeatType = repeat_type || "NONE";
        const finalTargetDate = target_date || todayStr;

        try {
            const [result]: any = await pool.query(
                "INSERT INTO todos (user_id, task_name, is_completed, repeat_type, target_date) VALUES (?, ?, FALSE, ?, ?)",
                [userId, task_name, finalRepeatType, finalTargetDate],
            );

            res.status(201).json({
                id: result.insertId,
                user_id: parseInt(userId, 10),
                task_name,
                is_completed: 0,
                repeat_type: finalRepeatType,
                target_date: finalTargetDate,
            });
        } catch (error) {
            console.error("할 일 추가 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

// 할 일 완료 상태 토글 및 보상/보스 데미지/스트릭 연동
app.patch(
    "/todos/:todoId/toggle",
    async (req: Request, res: Response): Promise<any> => {
        const todoId = req.params.todoId;
        const { todayStr, yesterdayStr } = getKstDates();

        try {
            const [todoRows]: any = await pool.query(
                'SELECT user_id, is_completed, IFNULL(repeat_type, "NONE") as repeat_type, IFNULL(last_damage, 10) as last_damage FROM todos WHERE id = ?',
                [todoId],
            );
            if (todoRows.length === 0) {
                return res
                    .status(404)
                    .json({ message: "할 일을 찾을 수 없습니다." });
            }

            const todo = todoRows[0];
            const userId = todo.user_id;
            const isCurrentlyCompleted = todo.is_completed === 1;

            // 유저가 현재 선택한 보스 조회
            const [userBossRows]: any = await pool.query(
                `SELECT b.* FROM users u 
                 JOIN bosses b ON u.current_boss_id = b.id 
                 WHERE u.id = ? AND b.status = 'ACTIVE'`,
                [userId],
            );
            const selectedBoss =
                userBossRows.length > 0 ? userBossRows[0] : null;

            let bossDefeated = false;
            let defeatedBossName = "";
            let earnedGold = 0;
            let damageDealt = 0;

            if (!isCurrentlyCompleted) {
                // 1. 경험치 +10 및 레벨업 처리
                await pool.query(
                    "UPDATE users SET exp = exp + 10 WHERE id = ?",
                    [userId],
                );
                await pool.query(
                    "UPDATE users SET level = level + 1, exp = exp - 100 WHERE id = ? AND exp >= 100",
                    [userId],
                );

                // 2. 당일 첫 완료 시 스트릭 +1 및 날짜 갱신
                await pool.query(
                    `UPDATE users 
                     SET streak = IFNULL(streak, 0) + 1, last_streak_date = ? 
                     WHERE id = ? AND (last_streak_date IS NULL OR last_streak_date != ?)`,
                    [todayStr, userId, todayStr],
                );

                // 3. 최신 레벨·스트릭 기반 데미지 계산 (레벨 지수 * 스트릭 로그)
                const [statRows]: any = await pool.query(
                    "SELECT level, streak FROM users WHERE id = ?",
                    [userId],
                );
                const { level, streak } = statRows[0];

                const baseDamage = 10;
                const levelMultiplier = Math.pow(1.15, Math.max(0, level - 1));
                const streakMultiplier =
                    1 + 0.5 * Math.log(Math.max(0, streak) + 1);
                damageDealt = Math.round(
                    baseDamage * levelMultiplier * streakMultiplier,
                );

                // 4. 선택한 보스가 있을 때만 보스 체력 차감, 보스별 랭킹·월간 데미지 누적
                if (selectedBoss) {
                    await pool.query(
                        `INSERT INTO boss_rankings (boss_id, user_id, damage) 
                         VALUES (?, ?, ?) 
                         ON DUPLICATE KEY UPDATE damage = damage + ?`,
                        [selectedBoss.id, userId, damageDealt, damageDealt],
                    );
                    await pool.query(
                        "UPDATE users SET monthly_damage = IFNULL(monthly_damage, 0) + ? WHERE id = ?",
                        [damageDealt, userId],
                    );
                    await pool.query(
                        "UPDATE bosses SET current_hp = GREATEST(0, current_hp - ?) WHERE id = ?",
                        [damageDealt, selectedBoss.id],
                    );
                }

                // 5. 반복 유형별 퀘스트 상태 처리
                if (todo.repeat_type === "NONE") {
                    await pool.query("DELETE FROM todos WHERE id = ?", [
                        todoId,
                    ]);
                } else if (todo.repeat_type === "WEEKLY") {
                    await pool.query(
                        "UPDATE todos SET is_completed = 0, last_damage = 0, target_date = DATE_ADD(?, INTERVAL 7 DAY) WHERE id = ?",
                        [todayStr, todoId],
                    );
                } else {
                    await pool.query(
                        "UPDATE todos SET is_completed = 1, last_damage = ? WHERE id = ?",
                        [selectedBoss ? damageDealt : 0, todoId],
                    );
                }

                // 6. 선택한 보스 처치 판정 및 1,000 골드 기여도 비례 분배
                if (
                    selectedBoss &&
                    selectedBoss.current_hp - damageDealt <= 0
                ) {
                    bossDefeated = true;
                    defeatedBossName = selectedBoss.name;

                    const [participants]: any = await pool.query(
                        "SELECT user_id, damage FROM boss_rankings WHERE boss_id = ? AND damage > 0",
                        [selectedBoss.id],
                    );

                    const totalDamage = participants.reduce(
                        (sum: number, p: any) => sum + p.damage,
                        0,
                    );

                    if (totalDamage > 0) {
                        for (const p of participants) {
                            const reward = Math.round(
                                (p.damage / totalDamage) * 1000,
                            );

                            await pool.query(
                                "UPDATE users SET gold = IFNULL(gold, 0) + ? WHERE id = ?",
                                [reward, p.user_id],
                            );

                            if (p.user_id === userId) {
                                earnedGold = reward;
                            } else {
                                // 오프라인/타 유저용 보상 알림 저장
                                const msg = `보스가 처치되었습니다! 당신의 보상 : 금화 ${reward} G`;
                                await pool.query(
                                    "INSERT INTO notifications (user_id, type, message) VALUES (?, 'BOSS_REWARD', ?)",
                                    [p.user_id, msg],
                                );
                            }
                        }
                    }

                    // 이 보스를 선택 중이던 모든 유저의 선택 해제 및 해당 보스 랭킹 초기화
                    await pool.query(
                        "UPDATE users SET current_boss_id = NULL WHERE current_boss_id = ?",
                        [selectedBoss.id],
                    );
                    await pool.query(
                        "DELETE FROM boss_rankings WHERE boss_id = ?",
                        [selectedBoss.id],
                    );

                    // 커스텀 보스는 DEFEATED 처리, 기본 보스는 체력 초기화 후 재출현
                    if (selectedBoss.creator_id !== null) {
                        await pool.query(
                            "UPDATE bosses SET status = 'DEFEATED', current_hp = 0 WHERE id = ?",
                            [selectedBoss.id],
                        );
                    } else {
                        await pool.query(
                            "UPDATE bosses SET current_hp = max_hp WHERE id = ?",
                            [selectedBoss.id],
                        );
                    }
                }
            } else {
                // [완료 -> 미완료] (DAILY 루틴 당일 체크 취소 시)
                const revertDamage = todo.last_damage || 0;

                await pool.query(
                    `UPDATE users 
                     SET 
                        level = CASE WHEN exp - 10 < 0 AND level > 1 THEN level - 1 ELSE level END,
                        exp = CASE 
                            WHEN exp - 10 < 0 AND level > 1 THEN exp - 10 + 100 
                            WHEN exp - 10 < 0 AND level = 1 THEN 0 
                            ELSE exp - 10 
                        END
                     WHERE id = ?`,
                    [userId],
                );

                if (selectedBoss && revertDamage > 0) {
                    await pool.query(
                        "UPDATE boss_rankings SET damage = GREATEST(0, damage - ?) WHERE boss_id = ? AND user_id = ?",
                        [revertDamage, selectedBoss.id, userId],
                    );
                    await pool.query(
                        "UPDATE users SET monthly_damage = GREATEST(0, IFNULL(monthly_damage, 0) - ?) WHERE id = ?",
                        [revertDamage, userId],
                    );
                    await pool.query(
                        "UPDATE bosses SET current_hp = LEAST(max_hp, current_hp + ?) WHERE id = ?",
                        [revertDamage, selectedBoss.id],
                    );
                }

                const [completedRows]: any = await pool.query(
                    "SELECT COUNT(*) as count FROM todos WHERE user_id = ? AND is_completed = 1 AND id != ?",
                    [userId, todoId],
                );

                if (completedRows[0].count === 0) {
                    await pool.query(
                        `UPDATE users 
                         SET streak = GREATEST(0, IFNULL(streak, 0) - 1), last_streak_date = ? 
                         WHERE id = ? AND last_streak_date = ?`,
                        [yesterdayStr, userId, todayStr],
                    );
                }

                if (todo.repeat_type !== "NONE") {
                    await pool.query(
                        "UPDATE todos SET is_completed = 0, last_damage = 0 WHERE id = ?",
                        [todoId],
                    );
                }
            }

            const [userRows]: any = await pool.query(
                `SELECT id, username, role, level, exp, streak, 
                        IFNULL(gold, 0) as gold, 
                        current_boss_id, 
                        IFNULL(monthly_damage, 0) as monthly_damage 
                 FROM users WHERE id = ?`,
                [userId],
            );

            res.json({
                message: "상태 변경 및 보스 데미지가 반영되었습니다.",
                user: userRows[0],
                damageDealt: selectedBoss ? damageDealt : 0,
                bossDefeated,
                defeatedBossName,
                earnedGold,
            });
        } catch (error) {
            console.error("상태 변경 실패:", error);
            res.status(500).json({ message: "서버 오류" });
        }
    },
);

// 할 일 삭제
app.delete("/todos/:todoId", async (req: Request, res: Response) => {
    const todoId = req.params.todoId;

    try {
        await pool.query("DELETE FROM todos WHERE id = ?", [todoId]);
        res.json({ message: "성공적으로 삭제되었습니다." });
    } catch (error) {
        console.error("할 일 삭제 실패:", error);
        res.status(500).json({ message: "서버 오류가 발생했습니다." });
    }
});

// ==========================================
// 7. 보스 레이드(Boss) API
// ==========================================

// 선택 가능한 모든 활성 보스 목록 조회
app.get("/bosses", async (req: Request, res: Response): Promise<any> => {
    try {
        const [rows]: any = await pool.query(
            "SELECT * FROM bosses WHERE status = 'ACTIVE' ORDER BY id ASC",
        );
        res.json(rows);
    } catch (error) {
        console.error("보스 목록 조회 실패:", error);
        res.status(500).json({ message: "서버 오류가 발생했습니다." });
    }
});

// 특정 보스의 기여도 랭킹 조회 API
app.get(
    "/bosses/:bossId/ranking",
    async (req: Request, res: Response): Promise<any> => {
        const bossId = req.params.bossId;

        try {
            const [rows]: any = await pool.query(
                `SELECT u.id, u.username, u.level, u.streak, br.damage 
                 FROM boss_rankings br
                 JOIN users u ON br.user_id = u.id
                 WHERE br.boss_id = ?
                 ORDER BY br.damage DESC, u.level DESC`,
                [bossId],
            );
            res.json(rows);
        } catch (error) {
            console.error("보스 랭킹 조회 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

// 공략할 보스 선택 및 변경 API (기존 보스 포기 시 랭킹 삭제 + 월간 데미지 차감 + 새 보스 0 DMG 등재)
app.post(
    "/users/:userId/select-boss",
    async (req: Request, res: Response): Promise<any> => {
        const userId = parseInt(req.params.userId as string, 10);
        const { bossId } = req.body;

        if (!bossId) {
            return res
                .status(400)
                .json({ message: "선택할 보스 ID가 필요합니다." });
        }

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            // 1. 선택한 보스가 활성 상태인지 확인
            const [bossRows]: any = await connection.query(
                "SELECT * FROM bosses WHERE id = ? AND status = 'ACTIVE'",
                [bossId],
            );
            if (bossRows.length === 0) {
                await connection.rollback();
                return res
                    .status(404)
                    .json({ message: "선택할 수 없는 보스입니다." });
            }

            // 2. 유저의 기존 선택 보스 확인
            const [userRows]: any = await connection.query(
                "SELECT current_boss_id FROM users WHERE id = ?",
                [userId],
            );
            if (userRows.length === 0) {
                await connection.rollback();
                return res
                    .status(404)
                    .json({ message: "유저를 찾을 수 없습니다." });
            }

            const oldBossId = userRows[0].current_boss_id;

            // 이미 같은 보스를 선택 중이면 그대로 반환
            if (oldBossId === bossId) {
                await connection.commit();
                return res.json({
                    message: "이미 선택된 보스입니다.",
                    boss: bossRows[0],
                });
            }

            // 3. 기존 보스가 있었다면 랭킹에서 삭제하고, 해당 데미지만큼 월간 누적 데미지 차감
            if (oldBossId !== null) {
                const [oldRankRows]: any = await connection.query(
                    "SELECT damage FROM boss_rankings WHERE boss_id = ? AND user_id = ?",
                    [oldBossId, userId],
                );
                const oldDamage =
                    oldRankRows.length > 0 ? oldRankRows[0].damage : 0;

                await connection.query(
                    "DELETE FROM boss_rankings WHERE boss_id = ? AND user_id = ?",
                    [oldBossId, userId],
                );

                if (oldDamage > 0) {
                    await connection.query(
                        "UPDATE users SET monthly_damage = GREATEST(0, IFNULL(monthly_damage, 0) - ?) WHERE id = ?",
                        [oldDamage, userId],
                    );
                }
            }

            // 4. 새 보스로 변경 및 새 보스 랭킹에 0 DMG로 등재
            await connection.query(
                "UPDATE users SET current_boss_id = ? WHERE id = ?",
                [bossId, userId],
            );
            await connection.query(
                `INSERT INTO boss_rankings (boss_id, user_id, damage) 
                 VALUES (?, ?, 0) 
                 ON DUPLICATE KEY UPDATE damage = damage`,
                [bossId, userId],
            );

            await connection.commit();
            res.json({
                message: "공략할 보스가 변경되었습니다.",
                boss: bossRows[0],
            });
        } catch (error) {
            await connection.rollback();
            console.error("보스 선택/변경 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        } finally {
            connection.release();
        }
    },
);

// 월간 누적 데미지 랭킹 조회 API
app.get(
    "/rankings/monthly",
    async (req: Request, res: Response): Promise<any> => {
        try {
            const [rows]: any = await pool.query(
                `SELECT id, username, level, streak, IFNULL(monthly_damage, 0) as monthly_damage
                 FROM users
                 WHERE IFNULL(monthly_damage, 0) > 0
                 ORDER BY monthly_damage DESC, level DESC`,
            );
            res.json(rows);
        } catch (error) {
            console.error("월간 랭킹 조회 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

const CUSTOM_BOSS_MIN_LEVEL = 10;
const CUSTOM_BOSS_COST = 100000;
const DEFAULT_CUSTOM_BOSS_IMAGE =
    "https://placehold.co/300x300.png?text=Custom+Boss";

// 커스텀 보스 이미지 업로드 API (Cloudinary 연동)
app.post(
    "/upload/boss-image",
    upload.single("image"),
    async (req: Request, res: Response): Promise<any> => {
        if (!req.file) {
            return res
                .status(400)
                .json({ message: "업로드할 이미지 파일이 없습니다." });
        }

        try {
            const uploadResult: any = await new Promise((resolve, reject) => {
                const stream = cloudinary.uploader.upload_stream(
                    {
                        folder: "workadventure_bosses",
                        resource_type: "image",
                    },
                    (error: any, result: any) => {
                        if (error) reject(error);
                        else resolve(result);
                    },
                );
                stream.end(req.file!.buffer);
            });

            // Cloudinary가 발급한 영구 HTTPS URL 반환
            res.status(201).json({ imageUrl: uploadResult.secure_url });
        } catch (error) {
            console.error("Cloudinary 이미지 업로드 실패:", error);
            res.status(500).json({
                message: "이미지 업로드 중 서버 오류가 발생했습니다.",
            });
        }
    },
);

// 1. 커스텀 보스 소환 요청 API (Lv.10 이상, 100,000 G 소비 -> PENDING 등록)
app.post(
    "/bosses/custom",
    async (req: Request, res: Response): Promise<any> => {
        const { userId, name, max_hp, image_url } = req.body;

        if (!userId || !name || !max_hp) {
            return res.status(400).json({
                message: "보스 이름과 체력(HP)을 모두 입력해 주세요.",
            });
        }

        const parsedHp = parseInt(max_hp, 10);
        if (isNaN(parsedHp) || parsedHp < 500 || parsedHp > 100000) {
            return res.status(400).json({
                message:
                    "보스 체력은 500 ~ 100,000 사이의 숫자로 입력해 주세요.",
            });
        }

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            const [userRows]: any = await connection.query(
                "SELECT level, IFNULL(gold, 0) as gold FROM users WHERE id = ? FOR UPDATE",
                [userId],
            );
            if (userRows.length === 0) {
                await connection.rollback();
                return res
                    .status(404)
                    .json({ message: "유저를 찾을 수 없습니다." });
            }

            const user = userRows[0];
            if (user.level < CUSTOM_BOSS_MIN_LEVEL) {
                await connection.rollback();
                return res.status(403).json({
                    message: `커스텀 보스는 Lv.${CUSTOM_BOSS_MIN_LEVEL} 이상부터 소환할 수 있습니다. (현재 Lv.${user.level})`,
                });
            }

            if (user.gold < CUSTOM_BOSS_COST) {
                await connection.rollback();
                return res.status(400).json({
                    message: `골드가 부족합니다. (${CUSTOM_BOSS_COST.toLocaleString()} G 필요, 현재 ${user.gold.toLocaleString()} G)`,
                });
            }

            // 골드 차감
            await connection.query(
                "UPDATE users SET gold = gold - ? WHERE id = ?",
                [CUSTOM_BOSS_COST, userId],
            );

            // PENDING 상태로 커스텀 보스 등록
            const finalImageUrl =
                image_url && image_url.trim().length > 0
                    ? image_url.trim()
                    : DEFAULT_CUSTOM_BOSS_IMAGE;

            const [result]: any = await connection.query(
                `INSERT INTO bosses (name, max_hp, current_hp, image_url, creator_id, status) 
                 VALUES (?, ?, ?, ?, ?, 'PENDING')`,
                [name.trim(), parsedHp, parsedHp, finalImageUrl, userId],
            );

            await connection.commit();
            res.status(201).json({
                message:
                    "커스텀 보스 소환 요청이 접수되었습니다. 관리자 검토 후 소환됩니다.",
                bossId: result.insertId,
            });
        } catch (error) {
            await connection.rollback();
            console.error("커스텀 보스 소환 요청 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        } finally {
            connection.release();
        }
    },
);

// 2. 내가 신청한 커스텀 보스 목록 조회 API
app.get(
    "/users/:userId/custom-bosses",
    async (req: Request, res: Response): Promise<any> => {
        const userId = parseInt(req.params.userId as string, 10);
        try {
            const [rows]: any = await pool.query(
                `SELECT id, name, max_hp, current_hp, image_url, status, reject_reason, created_at
                 FROM bosses
                 WHERE creator_id = ?
                 ORDER BY created_at DESC`,
                [userId],
            );
            res.json(rows);
        } catch (error) {
            console.error("내 커스텀 보스 목록 조회 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

// 3. 검토 통과 전 커스텀 보스 소환 취소 API (PENDING 상태만 취소 가능 + 100,000 G 환불)
app.patch(
    "/bosses/custom/:bossId/cancel",
    async (req: Request, res: Response): Promise<any> => {
        const bossId = parseInt(req.params.bossId as string, 10);
        const { userId } = req.body;

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            const [bossRows]: any = await connection.query(
                "SELECT creator_id, status FROM bosses WHERE id = ? FOR UPDATE",
                [bossId],
            );

            if (bossRows.length === 0) {
                await connection.rollback();
                return res
                    .status(404)
                    .json({ message: "보스를 찾을 수 없습니다." });
            }

            const boss = bossRows[0];
            if (boss.creator_id !== parseInt(userId, 10)) {
                await connection.rollback();
                return res.status(403).json({
                    message: "본인이 요청한 보스만 취소할 수 있습니다.",
                });
            }

            if (boss.status !== "PENDING") {
                await connection.rollback();
                return res.status(400).json({
                    message: "검토 대기 중인 요청만 취소할 수 있습니다.",
                });
            }

            // CANCELED 상태로 변경 및 100,000 G 환불
            await connection.query(
                "UPDATE bosses SET status = 'CANCELED' WHERE id = ?",
                [bossId],
            );
            await connection.query(
                "UPDATE users SET gold = IFNULL(gold, 0) + ? WHERE id = ?",
                [CUSTOM_BOSS_COST, boss.creator_id],
            );

            await connection.commit();
            res.json({
                message: `소환 요청이 취소되었으며 ${CUSTOM_BOSS_COST.toLocaleString()} G가 환불되었습니다.`,
            });
        } catch (error) {
            await connection.rollback();
            console.error("커스텀 보스 취소 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        } finally {
            connection.release();
        }
    },
);

// 4. [관리자] 검토 대기(PENDING) 중인 커스텀 보스 목록 조회 API
app.get(
    "/admin/bosses/pending",
    async (req: Request, res: Response): Promise<any> => {
        const adminId = req.query.adminId as string;

        try {
            const [adminRows]: any = await pool.query(
                "SELECT role FROM users WHERE id = ?",
                [adminId],
            );
            if (adminRows.length === 0 || adminRows[0].role !== "ADMIN") {
                return res
                    .status(403)
                    .json({ message: "관리자 권한이 필요합니다." });
            }

            const [rows]: any = await pool.query(
                `SELECT b.id, b.name, b.max_hp, b.image_url, b.creator_id, b.created_at, u.username as creator_name
                 FROM bosses b
                 JOIN users u ON b.creator_id = u.id
                 WHERE b.status = 'PENDING'
                 ORDER BY b.created_at ASC`,
            );
            res.json(rows);
        } catch (error) {
            console.error("검토 대기 보스 조회 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

// 5. [관리자] 커스텀 보스 승인 / 반려 처리 API (반려 시 사유 저장 + 100,000 G 환불 + 알림 생성)
app.patch(
    "/admin/bosses/:bossId/review",
    async (req: Request, res: Response): Promise<any> => {
        const bossId = parseInt(req.params.bossId as string, 10);
        const { adminId, action, rejectReason } = req.body; // action: 'APPROVE' | 'REJECT'

        if (!["APPROVE", "REJECT"].includes(action)) {
            return res.status(400).json({
                message: "올바른 처리 방식(APPROVE/REJECT)이 아닙니다.",
            });
        }

        if (action === "REJECT" && (!rejectReason || !rejectReason.trim())) {
            return res
                .status(400)
                .json({ message: "반려 사유를 반드시 입력해 주세요." });
        }

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();

            // 관리자 권한 검증
            const [adminRows]: any = await connection.query(
                "SELECT role FROM users WHERE id = ?",
                [adminId],
            );
            if (adminRows.length === 0 || adminRows[0].role !== "ADMIN") {
                await connection.rollback();
                return res
                    .status(403)
                    .json({ message: "관리자 권한이 필요합니다." });
            }

            const [bossRows]: any = await connection.query(
                "SELECT id, name, creator_id, status FROM bosses WHERE id = ? FOR UPDATE",
                [bossId],
            );
            if (bossRows.length === 0) {
                await connection.rollback();
                return res
                    .status(404)
                    .json({ message: "보스를 찾을 수 없습니다." });
            }

            const boss = bossRows[0];
            if (boss.status !== "PENDING") {
                await connection.rollback();
                return res
                    .status(400)
                    .json({ message: "이미 처리되었거나 취소된 요청입니다." });
            }

            if (action === "APPROVE") {
                await connection.query(
                    "UPDATE bosses SET status = 'ACTIVE' WHERE id = ?",
                    [bossId],
                );

                const msg = `커스텀 보스 소환 요청이 통과되었습니다! 보스 소환 : ${boss.name}`;
                await connection.query(
                    "INSERT INTO notifications (user_id, type, message) VALUES (?, 'CUSTOM_BOSS_APPROVED', ?)",
                    [boss.creator_id, msg],
                );
            } else {
                const trimmedReason = rejectReason.trim();
                await connection.query(
                    "UPDATE bosses SET status = 'REJECTED', reject_reason = ? WHERE id = ?",
                    [trimmedReason, bossId],
                );

                // 반려 시 사용한 100,000 G 환불
                await connection.query(
                    "UPDATE users SET gold = IFNULL(gold, 0) + ? WHERE id = ?",
                    [CUSTOM_BOSS_COST, boss.creator_id],
                );

                const msg = `커스텀 보스 소환 요청이 반려되었습니다. 보스 소환 실패 : ${boss.name}, 사유 : ${trimmedReason}`;
                await connection.query(
                    "INSERT INTO notifications (user_id, type, message) VALUES (?, 'CUSTOM_BOSS_REJECTED', ?)",
                    [boss.creator_id, msg],
                );
            }

            await connection.commit();
            res.json({
                message:
                    action === "APPROVE"
                        ? `[${boss.name}] 보스가 승인되어 소환되었습니다.`
                        : `[${boss.name}] 보스가 반려되었으며 100,000 G가 환불되었습니다.`,
            });
        } catch (error) {
            await connection.rollback();
            console.error("보스 검토 처리 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        } finally {
            connection.release();
        }
    },
);

// [알림 API] 미확인 알림 목록 조회 (오래된 순으로 정렬하여 순차 출력)
app.get(
    "/users/:userId/notifications/unread",
    async (req: Request, res: Response): Promise<any> => {
        const userId = parseInt(req.params.userId as string, 10);

        try {
            const [rows]: any = await pool.query(
                `SELECT id, type, message, created_at
                 FROM notifications
                 WHERE user_id = ? AND is_read = FALSE
                 ORDER BY created_at ASC, id ASC`,
                [userId],
            );
            res.json(rows);
        } catch (error) {
            console.error("미확인 알림 조회 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

// [알림 API] 알림 읽음 처리 (전달받은 ID 목록만 일괄 읽음 처리)
app.patch(
    "/users/:userId/notifications/read",
    async (req: Request, res: Response): Promise<any> => {
        const userId = parseInt(req.params.userId as string, 10);
        const { notificationIds } = req.body;

        try {
            if (Array.isArray(notificationIds) && notificationIds.length > 0) {
                await pool.query(
                    "UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND id IN (?)",
                    [userId, notificationIds],
                );
            } else {
                await pool.query(
                    "UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE",
                    [userId],
                );
            }
            res.json({ message: "알림이 읽음 처리되었습니다." });
        } catch (error) {
            console.error("알림 읽음 처리 실패:", error);
            res.status(500).json({ message: "서버 오류가 발생했습니다." });
        }
    },
);

// ==========================================
// 8. 자정 스케줄러 및 서버 실행
// ==========================================

// 매일 자정(00:00) 자동 초기화 스케줄러
cron.schedule("0 0 * * *", async () => {
    const { todayStr, yesterdayStr } = getKstDates();
    try {
        // 1. 어제 할 일을 달성하지 않은 유저 스트릭 초기화
        await pool.query(
            `UPDATE users 
             SET streak = 0 
             WHERE last_streak_date IS NULL OR last_streak_date < ?`,
            [yesterdayStr],
        );

        // 2. 루틴 할 일 체크 해제 및 목표 날짜(target_date) 갱신
        await pool.query(
            `UPDATE todos 
             SET is_completed = 0,
                 target_date = CASE 
                     WHEN repeat_type = 'DAILY' AND target_date < ? THEN ?
                     WHEN repeat_type = 'WEEKLY' AND target_date < ? THEN DATE_ADD(target_date, INTERVAL 7 DAY)
                     ELSE target_date 
                 END
             WHERE IFNULL(repeat_type, 'NONE') != 'NONE'`,
            [todayStr, todayStr, todayStr],
        );
        console.log("자정 데이터 초기화 완료");
    } catch (error) {
        console.error("자정 초기화 에러:", error);
    }
});

const MONTHLY_REWARD_POOL = 10000; // 월간 랭킹 총 보상 골드 풀 (필요시 수정)

// 월간 랭킹 정산 및 초기화 공통 함수
const executeMonthlyReset = async () => {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 1. 이번 달 데미지가 1 이상인 유저들을 순위대로 조회
        const [participants]: any = await connection.query(
            `SELECT id, username, monthly_damage 
             FROM users 
             WHERE IFNULL(monthly_damage, 0) > 0 
             ORDER BY monthly_damage DESC, level DESC`,
        );

        const totalMonthlyDamage = participants.reduce(
            (sum: number, u: any) => sum + u.monthly_damage,
            0,
        );

        // 2. 기여도 비율(자신의 데미지 / 모든 사용자의 총 데미지)만큼 골드 지급 및 알림 저장
        if (totalMonthlyDamage > 0) {
            for (let i = 0; i < participants.length; i++) {
                const user = participants[i];
                const rank = i + 1;
                const reward = Math.round(
                    (user.monthly_damage / totalMonthlyDamage) *
                        MONTHLY_REWARD_POOL,
                );

                await connection.query(
                    "UPDATE users SET gold = IFNULL(gold, 0) + ? WHERE id = ?",
                    [reward, user.id],
                );

                const msg = `월간 랭킹이 초기화되었습니다! 당신의 종전 랭킹 : ${rank} 위, 당신이 받은 보상 : ${reward} G`;
                await connection.query(
                    "INSERT INTO notifications (user_id, type, message) VALUES (?, 'MONTHLY_REWARD', ?)",
                    [user.id, msg],
                );
            }
        }

        // 3. 모든 유저의 월간 누적 데미지 0으로 초기화
        await connection.query("UPDATE users SET monthly_damage = 0");

        await connection.commit();
        console.log(
            `월간 랭킹 정산 완료 (참여자: ${participants.length}명, 총 데미지: ${totalMonthlyDamage})`,
        );
        return {
            participantCount: participants.length,
            totalMonthlyDamage,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// 매월 1일 자정(00:00) 자동 월간 랭킹 정산 스케줄러
cron.schedule("0 0 1 * *", async () => {
    try {
        await executeMonthlyReset();
    } catch (error) {
        console.error("월간 랭킹 자동 정산 에러:", error);
    }
});

app.listen(port, () => {
    console.log(`서버가 http://localhost:${port} 에서 실행 중입니다.`);
});