# Raven Whitelist — FiveM Discord Bot

A Discord bot for automated Whitelist management and Penalty Card systems.
Connects directly to a FiveM server, built to scale (Autoscale) and handle bottlenecks with Redis & BullMQ.
Suitable for large servers with a high player count.

---

## Key Features

### 1. Whitelist Application System (Players)

- Automatic screening: requires character first/last names in English, supports auto-capitalize, validates date of birth, age, and height
- Anti-spam: uses Redis to check for repeated button clicks at the millisecond level
- Auto-Whitelist: admins can toggle this on/off via slash command
- Form data is stored in Redis, allowing the bot to run in cluster mode without losing data

### 2. Admin Commands (Slash Commands)

- `/admin check` — check application history and penalty history
- `/admin tp` — teleport to a player, or bring a player to you
- `/admin givemoney` / `/admin giveitem` — manage players
- `/admin block` — permanently ban a player (permanent red card + remove whitelist)
- `/admin autowhitelist` — toggle auto-approval mode (reads from Redis cache, very fast)
- Add your own commands in `config.json`

### 3. Penalty Card System

- `/admin card issue / remove` — manage penalty cards with automatic escalation (yellow/orange → red)
- When a player receives a red card, the bot removes their role and immediately fires an API call to kick/ban them in-game
- Penalty announcements are posted to a Discord channel via webhook

---

## Architecture

The system runs on a Message Queue (BullMQ) to keep the server from going down:

1. **Bot (`index.ts`)** — talks to Discord. When a player submits an application, the bot immediately pushes the job into the Redis queue and responds to the player first (takes less than 0.01 seconds)
2. **Redis Queue** — receives queued jobs and waits to distribute them to workers
3. **Worker (`worker.ts`)** — runs separately, can be scaled to multiple instances, pulls jobs from Redis to write to the database and communicate with the FiveM API

---

## Installation

### 1. Server Prerequisites

| Requirement    | Details                                           |
| -------------- | ------------------------------------------------- |
| Bun (v1.0+)    | Main runtime and package manager — https://bun.sh |
| MySQL Database | Stores application and ban history                |
| Redis Server   | Handles queue management and anti-spam            |
| PM2            | Keeps the bot running and manages clustering      |

Install Redis:

```bash
# Linux (Ubuntu/Debian)
sudo apt install redis-server

# Windows: use Memurai (https://www.memurai.com) or WSL
```

Install PM2 via Bun:

```bash
bun add -g pm2
```

### 2. Install the Bot

```bash
# 1. Clone or place the folder on your server, then navigate into it

# 2. Install dependencies
bun install
```

On first run, a `config.json` file will be created automatically. Fill in the values, then run the bot again.

### 3. Compile to Executable (for distribution)

To let clients run the bot easily without installing Node.js/Bun, run this command to build a `.exe` file:

```bash
bun build ./src/index.ts --compile --windows-icon ./raven.ico --outfile raven_bot.exe
bun build ./src/worker.ts --compile --windows-icon ./raven.ico --outfile raven_worker.exe
bun build ./src/scaler.ts --compile --windows-icon ./raven.ico --outfile raven_scaler.exe
```

**What each flag means**

| Flag                         | Meaning                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `--compile`                  | Bundles the code and runtime into a single executable file — the target machine doesn't need Node/Bun installed |
| `--windows-icon ./raven.ico` | Adds an icon to the .exe file (only applies when building for Windows)                                          |
| `--outfile <name>`           | Sets the output filename                                                                                        |

**Build everything with one command**

Run with:

```bash
bun run build:all
```

**Cross-Platform Compile**

By default, `--compile` builds for the OS you're currently running the command on. If you need to cross-compile — e.g. build from Linux to produce a file that runs on Windows — use the `--target` flag:

```bash
bun build ./src/index.ts --compile --target=bun-windows-x64 --outfile raven_bot.exe
```

Commonly used targets:

| Target             | For                 |
| ------------------ | ------------------- |
| `bun-windows-x64`  | Windows 64-bit      |
| `bun-linux-x64`    | Linux 64-bit        |
| `bun-linux-arm64`  | Linux ARM64         |
| `bun-darwin-x64`   | macOS Intel         |
| `bun-darwin-arm64` | macOS Apple Silicon |

Note: `--windows-icon` only works when the target is Windows.

## Configuring config.json

Edit the auto-generated `config.json` file as follows:

```json
{
  "language": "th",
  "discord": {
    "token": "BOT_TOKEN",
    "guildId": "DISCORD_SERVER_ID",
    "whitelistRoleId": "WHITELIST_ROLE_ID",
    "adminRoleId": "ADMIN_ROLE_ID",
    "logChannelId": "WHITELIST_REQUEST_CHANNEL_ID",
    "adminLogChannelId": "ADMIN_LOG_CHANNEL_ID",
    "yellowRoleId": "YELLOW_CARD_ROLE_ID",
    "orangeRoleId": "ORANGE_CARD_ROLE_ID",
    "redRoleId": "RED_CARD_ROLE_ID",
    "contactAdminRoleId": "CONTACT_ADMIN_ROLE_ID",
    "penaltyWebhookUrl": "https://discord.com/api/webhooks/xxxx/xxxx",
    "penaltyWebhookName": "Raven Guard",
    "penaltyWebhookAvatar": "https://i.imgur.com/AfFp7pu.png"
  },
  "setupMessage": {
    "title": "Whitelist Registration System",
    "description": "Welcome to the registration system. Please click the button below to start creating your character and request server access",
    "color": "#2b2d31",
    "thumbnailUrl": "",
    "imageUrl": "",
    "buttonLabel": "Register for Whitelist"
  },
  "database": {
    "host": "127.0.0.1",
    "user": "root",
    "password": "MYSQL_PASSWORD",
    "database": "DATABASE_NAME",
    "connectionLimit": 10
  },
  "databaseQuery": {
    "insertQuery": "INSERT INTO users (identifier, discord_id, firstname, lastname, dateofbirth, sex, height, inventory, accounts, skin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE discord_id = VALUES(discord_id), firstname = VALUES(firstname), lastname = VALUES(lastname)",
    "insertParams": [
      "discord:{discordId}",
      "discord:{discordId}",
      "{firstname}",
      "{lastname}",
      "{dob}",
      "{sex}",
      "{height}",
      "{inventory}",
      "{\"bank\": {bank}, \"money\": {money}, \"black_money\": 0}",
      "{skin}"
    ]
  },
  "startingStats": {
    "M": { "bank": 50000, "money": 5000 },
    "F": { "bank": 60000, "money": 6000 }
  },
  "defaultSkins": {
    "M": "{\"skin\": 0, \"sex\": 0}",
    "F": "{\"skin\": 0, \"sex\": 1}"
  },
  "characterModels": {
    "M": { "model": "mp_m_freemode_01", "defaultOutfit": "male_default" },
    "F": { "model": "mp_f_freemode_01", "defaultOutfit": "female_default" }
  },
  "timeBasedInventory": {
    "enabled": false,
    "startDate": "2026-06-01",
    "endDate": "2026-06-30",
    "inventory": "[]",
    "defaultInventory": "[]"
  },
  "redis": {
    "host": "127.0.0.1",
    "port": 6379,
    "password": ""
  },
  "fivem": {
    "endpoint": "http://127.0.0.1:30120/custom-command",
    "secretToken": "MY_SECRET_TOKEN",
    "requestTimeoutMs": 5000
  },
  "validation": {
    "age": { "min": 10, "max": 80 },
    "height": { "min": 135, "max": 200 },
    "nameMaxLength": 20,
    "namePattern": "^[A-Za-z][a-zA-Z\\s]*$",
    "autoCapitalizeName": true
  },
  "cards": {
    "yellowDurationDays": 7,
    "orangeDurationDays": 14,
    "redDurationDays": 30
  },
  "customAdminCommands": [
    {
      "name": "setjob",
      "description": "Set player job",
      "action": "custom_setjob",
      "params": [
        {
          "name": "job_name",
          "description": "Job name",
          "type": "string",
          "required": true
        },
        {
          "name": "grade",
          "description": "Job grade",
          "type": "number",
          "required": true
        }
      ]
    }
  ]
}
```

### Section Descriptions

| Key                             | Description                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------------ |
| `discord`                       | Discord bot token and various IDs                                                          |
| `setupMessage`                  | Customize the text and images of the registration button (`!setup-whitelist`)              |
| `database`                      | MySQL connection details                                                                   |
| `databaseQuery`                 | SQL query and params for inserting ESX characters — adjustable to match your server schema |
| `startingStats`                 | Starting money by gender (bank, money)                                                     |
| `defaultSkins`                  | Default skin JSON string by gender                                                         |
| `characterModels`               | Default character model and outfit                                                         |
| `timeBasedInventory`            | Special inventory for a date range, e.g. an event                                          |
| `redis`                         | Redis connection details                                                                   |
| `fivem`                         | Endpoint, secret token, and timeout for calling the FiveM API                              |
| `validation.age`                | Allowed age range (min/max)                                                                |
| `validation.height`             | Allowed height range (min/max) in cm                                                       |
| `validation.nameMaxLength`      | Maximum character length for first/last name                                               |
| `validation.namePattern`        | Regex for validating first/last name (default: English only)                               |
| `validation.autoCapitalizeName` | true = automatically capitalize the first letter                                           |
| `cards`                         | Duration of each penalty card type, in days                                                |
| `customAdminCommands`           | Add your own admin slash commands                                                          |

### Template Variables in databaseQuery.insertParams

| Variable      | Value                            |
| ------------- | -------------------------------- |
| `{discordId}` | Player's Discord ID              |
| `{firstname}` | Character first name             |
| `{lastname}`  | Character last name              |
| `{dob}`       | Date of birth, format DD/MM/YYYY |
| `{sex}`       | m or f                           |
| `{height}`    | Height (cm)                      |
| `{age}`       | Age (years)                      |
| `{bank}`      | Starting bank balance            |
| `{money}`     | Starting cash                    |
| `{inventory}` | Starting inventory (JSON string) |
| `{skin}`      | Starting skin data (JSON string) |

Note: you don't need to create database tables yourself — the bot will automatically create `whitelist_requests`, `player_cards`, `server_config`, and `contact_admin_flags` on startup.

---

## Getting Started

### Option 1: Run Manually (for testing)

Double-click to open these two programs together (leave them running):

1. `raven_bot.exe` (receives events from Discord)
2. `raven_scaler.exe` (spawns workers to process jobs automatically)

### Option 2: PM2 Ecosystem (recommended for production)

The `ecosystem.config.cjs` file is already prepared, working similarly to a Kubernetes Deployment:

- **raven-bot** — runs only 1 instance (replicas=1) as the gateway receiving events
- **raven-scaler** — runs only 1 instance, responsible for scaling workers up/down based on queue size

```bash
# Start the entire system
pm2 start ecosystem.config.cjs

# Check cluster status
pm2 monit

# View logs
pm2 logs

# Restart
pm2 restart all
```

### 5. Setting Up the Registration Button in Discord

1. Using an admin role (with Administrator permissions in Discord), type the command `!setup-whitelist` in the channel you want to use for registration
2. The bot will delete your message and create a "Registration Button" in its place
3. You can customize the text, color, banner image (`imageUrl`), and thumbnail image (`thumbnailUrl`) of this embed in `config.json` under the `setupMessage` section

---

## FiveM-Side Connection (FiveM API)

The bot sends data to FiveM via the configured `fivem.endpoint`, sending requests in 2 main cases:

Note: For the Whitelist system (when an application is accepted/approved), the bot writes the character directly into the MySQL database immediately — this step does not go through the FiveM API.

### 1. Core System (mandatory) — Kick a player when banned / whitelist revoked (`kick_player`)

If you haven't added any custom commands, the bot will only send data to FiveM when a player receives a red card (ban) or an admin revokes their whitelist, telling the server to kick that player from the game immediately:

```json
{
  "action": "kick_player",
  "data": {
    "discord_id": "1234567890",
    "reason": "Received red card: violated server rules"
  }
}
```

In-game behavior: the `fivem_api` script finds the online character matching that Discord ID and immediately runs `DropPlayer()`.

### 2. Optional System — Custom Admin Commands

If you want Discord admins to be able to spawn items, give money, or change a player's job in-game, configure `customAdminCommands` in `config.json` (if not needed, just leave it as an empty array `[]`).

Example payload when the `/setjob` command is run:

```json
{
  "action": "custom_setjob",
  "data": {
    "discord_id": "1234567890",
    "job_name": "police",
    "grade": 2
  }
}
```

---

## How to Add Custom Admin Commands

Add to `config.json` under the `customAdminCommands` key:

```json
"customAdminCommands": [
  {
    "name": "setjob",
    "description": "Set player job",
    "action": "custom_setjob",
    "params": [
      { "name": "job_name", "description": "Job name", "type": "string", "required": true },
      { "name": "grade", "description": "Job grade", "type": "number", "required": true }
    ]
  }
]
```

The `/setjob` command will be automatically registered and will send a payload to the FiveM endpoint.

---

## Project Structure

```
raven_whitelist/
├── src/
│   ├── index.ts        Main bot (gateway receiving Discord events)
│   ├── worker.ts       Worker pulling jobs from the Redis queue
│   ├── queue.ts        BullMQ queue configuration
│   ├── cache.ts        Redis cache (anti-spam, gender, auto-WL)
│   ├── database.ts     MySQL pool and query functions
│   ├── fivem.ts        HTTP client for calling the FiveM API
│   ├── cards.ts        Penalty card system logic
│   ├── commands.ts     Slash command registration & handlers
│   ├── validation.ts   Form data validation
│   └── config.ts       Loads and exports config from config.json
├── config.json         Main config file (auto-generated on first run)
├── ecosystem.config.cjs PM2 ecosystem config
├── package.json
└── bun.lock
```
