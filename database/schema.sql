CREATE DATABASE IF NOT EXISTS skyrush_local_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE skyrush_local_db;

CREATE TABLE IF NOT EXISTS username_pool (
    username_id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(32) NOT NULL UNIQUE,
    user_id INT NULL UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(190) NOT NULL UNIQUE,
    username VARCHAR(32) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    coins BIGINT NOT NULL DEFAULT 500,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_user_coins CHECK (coins >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS game_rounds (
    round_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    bet_amount BIGINT NOT NULL,
    crash_multiplier DECIMAL(10,2) NOT NULL,

    status ENUM('running', 'cashed_out', 'crashed')
        NOT NULL DEFAULT 'running',

    cashout_multiplier DECIMAL(10,2) NULL,
    payout BIGINT NOT NULL DEFAULT 0,

    started_at TIMESTAMP(3)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    ended_at TIMESTAMP(3) NULL,

    INDEX idx_round_user_status (user_id, status),

    CONSTRAINT fk_round_user
        FOREIGN KEY (user_id)
        REFERENCES users(user_id),

    CONSTRAINT chk_bet_positive
        CHECK (bet_amount > 0)
) ENGINE=InnoDB;

INSERT IGNORE INTO username_pool (username)
WITH RECURSIVE seq AS (
    SELECT 1 AS n

    UNION ALL

    SELECT n + 1
    FROM seq
    WHERE n < 1000
)
SELECT CONCAT('silkroad', LPAD(n, 4, '0'))
FROM seq;