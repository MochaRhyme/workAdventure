import dotenv from "dotenv";
dotenv.config();

import mysql from "mysql2/promise";

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "workadventure",
    port: parseInt(process.env.DB_PORT || "4000", 10),
    ssl: {
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
    },
});

export default pool;
