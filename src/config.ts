import fs from 'fs';
import path from 'path';

const configPath = path.join(process.cwd(), 'config.json');

const defaultTemplate = {
  language: "th",
  discord: {
    token: "YOUR_BOT_TOKEN_HERE",
    guildId: "YOUR_GUILD_ID",
    whitelistRoleId: "YOUR_WHITELIST_ROLE_ID",
    adminRoleId: "YOUR_ADMIN_ROLE_ID",
    logChannelId: "YOUR_LOG_CHANNEL_ID",
    adminLogChannelId: "YOUR_ADMIN_LOG_CHANNEL_ID",
    yellowRoleId: "YOUR_YELLOW_ROLE_ID",
    orangeRoleId: "YOUR_ORANGE_ROLE_ID",
    redRoleId: "YOUR_RED_ROLE_ID",
    contactAdminRoleId: "YOUR_CONTACT_ADMIN_ROLE_ID",
    penaltyWebhookUrl: "",
    penaltyWebhookName: "Raven Guard",
    penaltyWebhookAvatar: "https://i.imgur.com/AfFp7pu.png"
  },
  setupMessage: {
    title: "📋 Whitelist Registration",
    description: "Welcome! Click the button below to register.\n\n⚠️ **Note:**\n- Fill in truthful data.\n- Name and surname must be English.",
    color: "#2b2d31",
    thumbnailUrl: "",
    imageUrl: "",
    buttonLabel: "📝 Register Whitelist"
  },
  databaseQuery: {
    insertQuery: "INSERT INTO users (identifier, discord_id, firstname, lastname, dateofbirth, sex, height, inventory, accounts, skin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE discord_id = VALUES(discord_id), firstname = VALUES(firstname), lastname = VALUES(lastname)",
    insertParams: [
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
  redis: {
    host: "127.0.0.1",
    port: 6379,
    password: ""
  },
  fivem: {
    endpoint: "http://127.0.0.1:30120/custom-command",
    secretToken: "MY_SECRET_TOKEN",
    requestTimeoutMs: 5000
  },
  startingStats: {
    M: {
      bank: 50000,
      money: 5000,
    },
    F: {
      bank: 60000,
      money: 6000,
    }
  },
  defaultSkins: {
    M: '{"skin": 0, "sex": 0}',
    F: '{"skin": 0, "sex": 1}'
  },
  characterModels: {
    M: {
      model: "mp_m_freemode_01",
      defaultOutfit: "male_default"
    },
    F: {
      model: "mp_f_freemode_01",
      defaultOutfit: "female_default"
    }
  },
  validation: {
    age: { min: 10, max: 80 },
    height: { min: 135, max: 200 },
    nameMaxLength: 20,
    namePattern: "^[A-Za-z][a-zA-Z\\s]*$",
    autoCapitalizeName: true
  },
  cards: {
    yellowDurationDays: 7,
    orangeDurationDays: 14,
    redDurationDays: 30
  },
  customAdminCommands: [
    {
        name: 'setjob',
        description: 'Set player job',
        action: 'custom_setjob',
        params: [
            { name: 'job_name', description: 'Job name', type: 'string', required: true },
            { name: 'grade', description: 'Job grade', type: 'number', required: true },
        ],
    }
  ],
  timeBasedInventory: {
    enabled: false,
    startDate: "2026-06-01",
    endDate: "2026-06-30",
    inventory: "[]",
    defaultInventory: "[]"
  },
  autoscale: {
    minWorkers: 1,
    maxWorkers: 'max' as string | number,
    scaleUpThreshold: 5,
    scaleDownCooldownMs: 30000,
    checkIntervalMs: 3000,
    workerScript: 'raven_worker.exe'
  }
};

if (!fs.existsSync(configPath)) {
    console.log('⚠️ Config file not found, creating default...');
    fs.writeFileSync(configPath, JSON.stringify(defaultTemplate, null, 2), 'utf-8');
    console.log('✅ Created config.json. Please edit it and restart.');
    process.exit(1);
}

let loadedConfig: any;
try {
    const rawData = fs.readFileSync(configPath, 'utf-8');
    loadedConfig = JSON.parse(rawData);
} catch (error) {
    console.error('❌ Config file error or invalid format', error);
    process.exit(1);
}

export const config = {
    language: loadedConfig.language || defaultTemplate.language,
    discord: {
        token: loadedConfig.discord?.token || '',
        guildId: loadedConfig.discord?.guildId || '',
        whitelistRoleId: loadedConfig.discord?.whitelistRoleId || '',
        adminRoleId: loadedConfig.discord?.adminRoleId || '',
        logChannelId: loadedConfig.discord?.logChannelId || '',
        adminLogChannelId: loadedConfig.discord?.adminLogChannelId || '',
        yellowRoleId: loadedConfig.discord?.yellowRoleId || '',
        orangeRoleId: loadedConfig.discord?.orangeRoleId || '',
        redRoleId: loadedConfig.discord?.redRoleId || '',
        contactAdminRoleId: loadedConfig.discord?.contactAdminRoleId || '',
        penaltyWebhookUrl: loadedConfig.discord?.penaltyWebhookUrl || '',
        penaltyWebhookName: loadedConfig.discord?.penaltyWebhookName || 'Raven Guard 🛡️',
        penaltyWebhookAvatar: loadedConfig.discord?.penaltyWebhookAvatar || 'https://i.imgur.com/AfFp7pu.png',
    },
    setupMessage: {
        title: loadedConfig.setupMessage?.title || defaultTemplate.setupMessage.title,
        description: loadedConfig.setupMessage?.description || defaultTemplate.setupMessage.description,
        color: loadedConfig.setupMessage?.color || defaultTemplate.setupMessage.color,
        thumbnailUrl: loadedConfig.setupMessage?.thumbnailUrl || '',
        imageUrl: loadedConfig.setupMessage?.imageUrl || '',
        buttonLabel: loadedConfig.setupMessage?.buttonLabel || defaultTemplate.setupMessage.buttonLabel,
    },
    database: {
        host: loadedConfig.database?.host || '127.0.0.1',
        user: loadedConfig.database?.user || 'root',
        password: loadedConfig.database?.password || '',
        database: loadedConfig.database?.database || 'raven_core',
        connectionLimit: loadedConfig.database?.connectionLimit || 10,
        waitForConnections: true,
        queueLimit: 0,
    },
    databaseQuery: {
        insertQuery: loadedConfig.databaseQuery?.insertQuery || defaultTemplate.databaseQuery.insertQuery,
        insertParams: (loadedConfig.databaseQuery?.insertParams || defaultTemplate.databaseQuery.insertParams) as string[],
    },
    redis: {
        host: loadedConfig.redis?.host || '127.0.0.1',
        port: loadedConfig.redis?.port || 6379,
        password: loadedConfig.redis?.password || '',
    },
    fivem: {
        endpoint: loadedConfig.fivem?.endpoint || '',
        secretToken: loadedConfig.fivem?.secretToken || '',
        requestTimeoutMs: loadedConfig.fivem?.requestTimeoutMs || 5000,
    },
    startingStats: {
        M: {
            bank: loadedConfig.startingStats?.M?.bank ?? defaultTemplate.startingStats.M.bank,
            money: loadedConfig.startingStats?.M?.money ?? defaultTemplate.startingStats.M.money,
        },
        F: {
            bank: loadedConfig.startingStats?.F?.bank ?? defaultTemplate.startingStats.F.bank,
            money: loadedConfig.startingStats?.F?.money ?? defaultTemplate.startingStats.F.money,
        },
    } as const,
    defaultSkins: {
        M: loadedConfig.defaultSkins?.M ?? defaultTemplate.defaultSkins.M,
        F: loadedConfig.defaultSkins?.F ?? defaultTemplate.defaultSkins.F,
    } as const,
    characterModels: {
        M: {
            model: loadedConfig.characterModels?.M?.model || defaultTemplate.characterModels.M.model,
            defaultOutfit: loadedConfig.characterModels?.M?.defaultOutfit || defaultTemplate.characterModels.M.defaultOutfit,
        },
        F: {
            model: loadedConfig.characterModels?.F?.model || defaultTemplate.characterModels.F.model,
            defaultOutfit: loadedConfig.characterModels?.F?.defaultOutfit || defaultTemplate.characterModels.F.defaultOutfit,
        },
    } as const,
    validation: {
        age: { 
            min: loadedConfig.validation?.age?.min ?? 10, 
            max: loadedConfig.validation?.age?.max || 80 
        },
        height: { 
            min: loadedConfig.validation?.height?.min ?? 135, 
            max: loadedConfig.validation?.height?.max || 200 
        },
        nameMaxLength: loadedConfig.validation?.nameMaxLength || 20,
        namePattern: loadedConfig.validation?.namePattern 
            ? new RegExp(loadedConfig.validation.namePattern)
            : /^[A-Za-z][a-zA-Z\s]*$/,
        autoCapitalizeName: loadedConfig.validation?.autoCapitalizeName ?? true,
    },
    cards: {
        yellowDurationDays: loadedConfig.cards?.yellowDurationDays || 7,
        orangeDurationDays: loadedConfig.cards?.orangeDurationDays || 14,
        redDurationDays: loadedConfig.cards?.redDurationDays || 30,
    },
    customAdminCommands: loadedConfig.customAdminCommands || defaultTemplate.customAdminCommands,
    timeBasedInventory: {
        enabled:          loadedConfig.timeBasedInventory?.enabled ?? false,
        startDate:        loadedConfig.timeBasedInventory?.startDate ?? '2026-06-01',
        endDate:          loadedConfig.timeBasedInventory?.endDate   ?? '2026-06-30',
        inventory:        loadedConfig.timeBasedInventory?.inventory        ?? '[]',
        defaultInventory: loadedConfig.timeBasedInventory?.defaultInventory ?? '[]',
    },
    autoscale: {
        minWorkers:          loadedConfig.autoscale?.minWorkers          ?? 1,
        maxWorkers:          loadedConfig.autoscale?.maxWorkers          ?? 'max',
        scaleUpThreshold:    loadedConfig.autoscale?.scaleUpThreshold    ?? 5,
        scaleDownCooldownMs: loadedConfig.autoscale?.scaleDownCooldownMs ?? 30000,
        checkIntervalMs:     loadedConfig.autoscale?.checkIntervalMs     ?? 3000,
        workerScript:        loadedConfig.autoscale?.workerScript        ?? 'raven_worker.exe',
    },
};

export type Gender = keyof typeof config.defaultSkins;