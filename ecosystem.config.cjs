module.exports = {
  apps: [
    {
      name: 'raven-bot',
      script: 'raven_bot.exe',
      interpreter: 'none',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: { NODE_ENV: 'production' }
    },
    {
      name: 'raven-scaler',
      script: 'raven_scaler.exe',
      interpreter: 'none',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: { NODE_ENV: 'production' }
    }
  ]
};
